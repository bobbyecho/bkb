import { previewValue } from '@bkbdev/core/plugin';
import { SQLITE_STATEMENT_CHARACTERS } from '../../../protocol/src/sqlite-provider';
import type { SqliteStatement } from '../../../protocol/src/sqlite-provider';
import { countFailure, describeConnection, nextId, publishSqliteEvent, sqliteState } from './hub';
import { textOf } from './patch';
import { transactionStep, writesData } from './sql-text';
import type {
  ConnectionHandle,
  SqliteCapture,
  SqliteReader,
  StartedStatement,
  StatementCall,
  StatementOutcome,
  Summarize,
} from './types';

const ERROR_CHARACTERS = 1024;

function clock(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

// Runs the plugin's own work; a failure is counted and never reaches the app.
export function safely(work: () => void): void {
  try {
    work();
  } catch {
    countFailure();
  }
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function rowId(value: unknown): number | null {
  if (typeof value === 'bigint') return rowId(Number(value));
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

// The message of whatever the call failed with: an Error, a library's `{ message, code }`
// object, or a string.
export function describeError(error: unknown): string {
  let message: unknown = error;
  if (typeof error === 'object' && error !== null && 'message' in error) message = error.message;
  const text = textOf(message);
  return (text || 'Error').slice(0, ERROR_CHARACTERS);
}

function transactionOf(connection: ConnectionHandle, call: StatementCall, sql: string) {
  if (call.transactionId !== undefined) return call.transactionId;
  const step = transactionStep(sql);
  if (step === 'begin') connection.openTransaction = nextId('t');
  const current = connection.openTransaction;
  if (step === 'end') connection.openTransaction = null;
  return current;
}

function begin(connection: ConnectionHandle, call: StatementCall): StartedStatement | null {
  try {
    const sql = textOf(call.sql);
    return {
      connection,
      statementId: nextId('s'),
      sql: sql.slice(0, SQLITE_STATEMENT_CHARACTERS),
      sqlTruncated: sql.length > SQLITE_STATEMENT_CHARACTERS,
      params: call.params,
      hasParams: call.params !== undefined,
      method: call.method.slice(0, 64),
      startedAt: Date.now(),
      clock: clock(),
      transactionId: transactionOf(connection, call, sql),
    };
  } catch {
    countFailure();
    return null;
  }
}

function end(started: StartedStatement | null, outcome: StatementOutcome | null, error?: unknown) {
  if (!started) return;
  safely(() => {
    const changes = outcome ? count(outcome.changes) : null;
    const statement: SqliteStatement = {
      connectionId: started.connection.connectionId,
      statementId: started.statementId,
      sql: started.sql,
      sqlTruncated: started.sqlTruncated,
      params: started.hasParams ? previewValue(started.params) : null,
      method: started.method,
      startedAt: started.startedAt,
      durationMs: Math.max(0, clock() - started.clock),
      rows: outcome ? count(outcome.rows) : null,
      changes,
      lastInsertRowId: outcome ? rowId(outcome.lastInsertRowId) : null,
      error: outcome ? null : describeError(error),
      transactionId: started.transactionId,
      write: writesData(started.sql) || (changes !== null && changes > 0),
    };
    publishSqliteEvent({ kind: 'statement', timestamp: Date.now(), statement });
  });
}

function isPromise(value: unknown): value is Promise<unknown> {
  return value instanceof Promise;
}

function observe<T>(
  connection: ConnectionHandle,
  call: StatementCall,
  run: () => T,
  summarize: Summarize,
): T {
  const started = begin(connection, call);
  let result: T;
  try {
    result = run();
  } catch (error) {
    end(started, null, error);
    throw error;
  }
  const settled = (value: unknown): StatementOutcome => {
    try {
      return summarize(value);
    } catch {
      return {};
    }
  };
  if (!isPromise(result)) {
    end(started, settled(result));
    return result;
  }
  // A new promise that settles with the same value or error, so a rejection the app does not
  // handle is still reported as unhandled.
  return result.then(
    (value) => {
      end(started, settled(value));
      return value;
    },
    (error: unknown) => {
      end(started, null, error);
      throw error;
    },
  ) as T;
}

// The reporting functions one adapter is given, for its library.
export function createCapture(library: string): SqliteCapture {
  const opened = (name: string, read: SqliteReader): ConnectionHandle => {
    const handle: ConnectionHandle = {
      connectionId: nextId('c'),
      library,
      name: (name || 'database').slice(0, 1024),
      read,
      openTransaction: null,
    };
    sqliteState().connections.set(handle.connectionId, handle);
    const connection = describeConnection(handle);
    safely(() =>
      publishSqliteEvent({ kind: 'connection-opened', timestamp: Date.now(), connection }),
    );
    return handle;
  };
  const closed = (handle: ConnectionHandle): void => {
    if (!sqliteState().connections.delete(handle.connectionId)) return;
    const { connectionId } = handle;
    safely(() =>
      publishSqliteEvent({ kind: 'connection-closed', timestamp: Date.now(), connectionId }),
    );
  };
  return {
    opened,
    closed,
    begin,
    end,
    observe,
    newTransactionId: () => nextId('t'),
    failed: countFailure,
    connections: () =>
      [...sqliteState().connections.values()].filter((handle) => handle.library === library),
  };
}
