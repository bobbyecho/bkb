import { safely } from '../capture';
import { field, isObject, paramsOf, patchMethod, rowCount, undoAll } from '../patch';
import type { Method } from '../patch';
import type { BkbReadStatement } from '../read-statements';
import type {
  ConnectionHandle,
  SqliteAdapter,
  SqliteCapture,
  SqliteReader,
  Summarize,
} from '../types';

// expo-sqlite 14 and later (checked: 14.0.6, 58.0.18). Every database, including the ones
// `SQLiteProvider`, `useSQLiteContext` and ORMs on top open, is a `SQLiteDatabase`, so the
// adapter patches its prototype and the prepared statement's. `withTransactionAsync`,
// `withExclusiveTransactionAsync` and `withTransactionSync` run BEGIN and COMMIT through the
// patched `execAsync`/`execSync`, so their statements are reported with a transaction id.

const RUN_RESULT: Summarize = (result) => ({
  changes: field(result, 'changes'),
  lastInsertRowId: field(result, 'lastInsertRowId'),
});
const ALL_ROWS: Summarize = (result) => ({ rows: rowCount(result) });
const FIRST_ROW: Summarize = (result) => ({
  rows: result === null || result === undefined ? 0 : 1,
});
const NOTHING: Summarize = () => ({});

const DATABASE_CALLS: Array<[string, Summarize]> = [
  ['execAsync', NOTHING],
  ['execSync', NOTHING],
  ['runAsync', RUN_RESULT],
  ['runSync', RUN_RESULT],
  ['getFirstAsync', FIRST_ROW],
  ['getFirstSync', FIRST_ROW],
  ['getAllAsync', ALL_ROWS],
  ['getAllSync', ALL_ROWS],
];
const STATEMENT_CALLS = [
  'executeAsync',
  'executeSync',
  'executeForRawResultAsync',
  'executeForRawResultSync',
];
const EACH_CALLS = ['getEachAsync', 'getEachSync'];

interface StatementInfo {
  connection: ConnectionHandle | null;
  sql: unknown;
  // The method to report its executions under, or null for a statement the library prepared
  // inside a call that is reported itself (`runAsync` prepares, executes and finalizes).
  method: string | null;
}

interface ExpoState {
  capture: SqliteCapture;
  connections: WeakMap<object, ConnectionHandle>;
  statements: WeakMap<object, StatementInfo>;
  // Sources passed to getEachAsync/getEachSync whose statement is not prepared yet: the
  // generator prepares it on its first step.
  pendingEach: WeakMap<object, Array<{ sql: unknown; method: string }>>;
  // Above zero while a reported database call runs its synchronous part.
  insideCall: number;
  prepareAsync: Method;
}

type Prepared = {
  getColumnNamesAsync: () => Promise<string[]>;
  executeForRawResultAsync: (params: unknown) => Promise<{ getAllAsync: () => Promise<unknown> }>;
  finalizeAsync: () => Promise<void>;
};

function reader(state: ExpoState, database: object): SqliteReader {
  return async (statement: BkbReadStatement) => {
    const prepared = (await state.prepareAsync.call(database, statement.sql)) as Prepared;
    state.statements.set(prepared, { connection: null, sql: statement.sql, method: null });
    try {
      const columns = await prepared.getColumnNamesAsync();
      const result = await prepared.executeForRawResultAsync(statement.params);
      const rows = await result.getAllAsync();
      return { columns, rows: Array.isArray(rows) ? (rows as unknown[][]) : [] };
    } finally {
      await prepared.finalizeAsync();
    }
  };
}

function connectionOf(state: ExpoState, database: unknown): ConnectionHandle | null {
  if (!isObject(database)) return null;
  const known = state.connections.get(database);
  if (known) return known;
  const path = field(database, 'databasePath');
  const handle = state.capture.opened(
    typeof path === 'string' ? path : '',
    reader(state, database),
  );
  state.connections.set(database, handle);
  return handle;
}

function databaseCall(state: ExpoState, method: string, summarize: Summarize) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const connection = connectionOf(state, this);
      const run = () => {
        state.insideCall += 1;
        try {
          return original.apply(this, args);
        } finally {
          state.insideCall -= 1;
        }
      };
      if (!connection) return run();
      const call = { sql: args[0], params: paramsOf(args.slice(1)), method };
      return state.capture.observe(connection, call, run, summarize);
    };
}

// The generator prepares its statement later; remember the source so the statement is reported
// under getEachAsync/getEachSync.
function eachCall(state: ExpoState, method: string) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      safely(() => {
        if (!isObject(this)) return;
        const pending = state.pendingEach.get(this) ?? [];
        pending.push({ sql: args[0], method });
        state.pendingEach.set(this, pending.slice(-16));
      });
      return original.apply(this, args);
    };
}

function methodFor(state: ExpoState, database: unknown, sql: unknown): string | null {
  if (state.insideCall > 0) return null;
  const pending = isObject(database) ? state.pendingEach.get(database) : undefined;
  const index = pending ? pending.findIndex((entry) => entry.sql === sql) : -1;
  if (!pending || index < 0) return 'statement';
  return pending.splice(index, 1)[0]?.method ?? 'statement';
}

function prepareCall(state: ExpoState) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const sql = args[0];
      let info: StatementInfo | null = null;
      safely(() => {
        info = { connection: connectionOf(state, this), sql, method: methodFor(state, this, sql) };
      });
      const remember = (statement: unknown): void => {
        if (info && isObject(statement)) state.statements.set(statement, info);
      };
      const result = original.apply(this, args);
      if (!(result instanceof Promise)) {
        safely(() => remember(result));
        return result;
      }
      return result.then((statement: unknown) => {
        safely(() => remember(statement));
        return statement;
      });
    };
}

function statementCall(state: ExpoState, name: string) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const info = isObject(this) ? state.statements.get(this) : undefined;
      const run = () => original.apply(this, args);
      if (!info || !info.connection || info.method === null) return run();
      const method = info.method === 'statement' ? 'statement.' + name : info.method;
      const call = { sql: info.sql, params: paramsOf(args), method };
      return state.capture.observe(info.connection, call, run, RUN_RESULT);
    };
}

function closeCall(state: ExpoState) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const result = original.apply(this, args);
      safely(() => {
        const handle = isObject(this) ? state.connections.get(this) : undefined;
        if (handle && isObject(this)) {
          state.connections.delete(this);
          state.capture.closed(handle);
        }
      });
      return result;
    };
}

function prototypeOf(module: unknown, name: string): object {
  const prototype = field(field(module, name), 'prototype');
  if (!isObject(prototype)) throw new Error('expo-sqlite has no ' + name + '.');
  return prototype;
}

function install(module: unknown, capture: SqliteCapture): () => void {
  const database = prototypeOf(module, 'SQLiteDatabase');
  const statement = prototypeOf(module, 'SQLiteStatement');
  const prepareAsync = field(database, 'prepareAsync');
  if (typeof prepareAsync !== 'function') throw new Error('expo-sqlite has no prepareAsync.');
  const state: ExpoState = {
    capture,
    connections: new WeakMap(),
    statements: new WeakMap(),
    pendingEach: new WeakMap(),
    insideCall: 0,
    prepareAsync: prepareAsync as Method,
  };
  return undoAll([
    ...DATABASE_CALLS.map(([name, summarize]) =>
      patchMethod(database, name, databaseCall(state, name, summarize)),
    ),
    ...EACH_CALLS.map((name) => patchMethod(database, name, eachCall(state, name))),
    ...['prepareAsync', 'prepareSync'].map((name) =>
      patchMethod(database, name, prepareCall(state)),
    ),
    ...['closeAsync', 'closeSync'].map((name) => patchMethod(database, name, closeCall(state))),
    ...STATEMENT_CALLS.map((name) => patchMethod(statement, name, statementCall(state, name))),
  ]);
}

export const expoSqliteAdapter: SqliteAdapter = {
  package: 'expo-sqlite',
  supports: (version) => Number(/^\d+/.exec(version)?.[0] ?? 0) >= 14,
  install,
};
