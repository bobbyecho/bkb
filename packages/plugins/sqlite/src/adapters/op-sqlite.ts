import { safely } from '../capture';
import { sqliteState } from '../hub';
import { field, isObject, patchMethod, rowCount, rowsFromObjects, undoAll } from '../patch';
import type { Method } from '../patch';
import type { BkbReadStatement } from '../read-statements';
import type {
  ConnectionHandle,
  SqliteAdapter,
  SqliteCapture,
  SqliteRows,
  StartedStatement,
  Summarize,
} from '../types';

// @op-engineering/op-sqlite (checked: 9.0.0, 19.0.7). `open()` returns a plain object, and the
// package re-exports `open` with `export *`, which Metro's module transform turns into a getter
// that cannot be replaced. So the plugin's `bkb.wrap` rule wraps the app's `open(...)` and
// `openAsync(...)` calls with `trackOpSqlite`, and this adapter patches each returned
// connection. `transaction()` runs BEGIN, the statements and COMMIT through the patched
// `executeSync` and `execute`, so they are reported with a transaction id.

const QUERY_CALLS = [
  'execute',
  'executeAsync',
  'executeSync',
  'executeRaw',
  'executeRawAsync',
  'executeRawSync',
  'executeWithHostObjects',
];

const QUERY_RESULT: Summarize = (result) => ({
  rows: rowCount(result) ?? rowCount(field(result, 'rows')) ?? rowCount(field(result, 'rawRows')),
  changes: field(result, 'rowsAffected'),
  lastInsertRowId: field(result, 'insertId'),
});

function toRows(result: unknown): SqliteRows {
  const columns = field(result, 'columnNames');
  const raw = field(result, 'rawRows');
  if (Array.isArray(raw) && Array.isArray(columns))
    return { columns: columns as string[], rows: raw as unknown[][] };
  const rows = field(result, 'rows');
  return rowsFromObjects(Array.isArray(rows) ? rows : [], columns);
}

function databaseName(database: object): string {
  try {
    const path = (database as { getDbPath?: () => unknown }).getDbPath?.();
    return typeof path === 'string' ? path : '';
  } catch {
    return '';
  }
}

function queryCall(capture: SqliteCapture, connection: ConnectionHandle, method: string) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const call = { sql: args[0], params: args[1], method };
      return capture.observe(connection, call, () => original.apply(this, args), QUERY_RESULT);
    };
}

// One report per command. The batch runs in its own transaction, so they share an id; the
// library gives only the batch's total, so each command reports no counts.
function batchCall(capture: SqliteCapture, connection: ConnectionHandle) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const commands = Array.isArray(args[0]) ? (args[0] as unknown[]) : [];
      const transactionId = capture.newTransactionId();
      const started: Array<StartedStatement | null> = commands.map((command) =>
        capture.begin(connection, {
          sql: Array.isArray(command) ? command[0] : command,
          params: Array.isArray(command) ? command[1] : undefined,
          method: 'executeBatch',
          transactionId,
        }),
      );
      const settle = (failed: boolean, error?: unknown) =>
        started.forEach((statement) => capture.end(statement, failed ? null : {}, error));
      let result: unknown;
      try {
        result = original.apply(this, args);
      } catch (error) {
        settle(true, error);
        throw error;
      }
      if (!(result instanceof Promise)) {
        settle(false);
        return result;
      }
      return result.then(
        (value: unknown) => {
          settle(false);
          return value;
        },
        (error: unknown) => {
          settle(true, error);
          throw error;
        },
      );
    };
}

// The prepared statement keeps the parameters of its last bind.
function trackStatement(capture: SqliteCapture, connection: ConnectionHandle, sql: unknown) {
  return (statement: unknown): void => {
    let params: unknown;
    for (const name of ['bind', 'bindSync'])
      patchMethod(
        statement,
        name,
        (original) =>
          function (this: unknown, ...args: unknown[]) {
            params = args[0];
            return original.apply(this, args);
          },
      );
    for (const name of ['execute', 'executeSync'])
      patchMethod(
        statement,
        name,
        (original) =>
          function (this: unknown, ...args: unknown[]) {
            const call = { sql, params, method: 'statement.' + name };
            return capture.observe(
              connection,
              call,
              () => original.apply(this, args),
              QUERY_RESULT,
            );
          },
      );
  };
}

function prepareCall(capture: SqliteCapture, connection: ConnectionHandle) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const statement = original.apply(this, args);
      safely(() => trackStatement(capture, connection, args[0])(statement));
      return statement;
    };
}

function closeCall(capture: SqliteCapture, connection: ConnectionHandle) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const result = original.apply(this, args);
      safely(() => capture.closed(connection));
      return result;
    };
}

function trackDatabase(capture: SqliteCapture, tracked: WeakSet<object>, undos: Array<() => void>) {
  return (database: unknown): void => {
    if (!isObject(database) || tracked.has(database)) return;
    tracked.add(database);
    const execute = field(database, 'execute');
    if (typeof execute !== 'function') return;
    const read = async (statement: BkbReadStatement) =>
      toRows(await (execute as Method).call(database, statement.sql, statement.params));
    const connection = capture.opened(databaseName(database), read);
    for (const name of QUERY_CALLS)
      undos.push(patchMethod(database, name, queryCall(capture, connection, name)));
    undos.push(patchMethod(database, 'executeBatch', batchCall(capture, connection)));
    undos.push(patchMethod(database, 'prepareStatement', prepareCall(capture, connection)));
    for (const name of ['close', 'closeAsync', 'delete'])
      undos.push(patchMethod(database, name, closeCall(capture, connection)));
  };
}

// The module is not needed: connections reach the adapter through `trackOpSqlite`.
function install(_module: unknown, capture: SqliteCapture): () => void {
  const undos: Array<() => void> = [];
  const state = sqliteState();
  const tracker = trackDatabase(capture, new WeakSet(), undos);
  state.opSqliteTracker = tracker;
  return () => {
    if (state.opSqliteTracker === tracker) state.opSqliteTracker = null;
    undoAll(undos)();
  };
}

export const opSqliteAdapter: SqliteAdapter = {
  package: '@op-engineering/op-sqlite',
  supports: (version) => Number(/^\d+/.exec(version)?.[0] ?? 0) >= 9,
  install,
};
