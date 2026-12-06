import { describeError, safely } from '../capture';
import { field, isObject, patchMethod, rowsFromObjects, undoAll } from '../patch';
import type { Method } from '../patch';
import type { BkbReadStatement } from '../read-statements';
import type { ConnectionHandle, SqliteAdapter, SqliteCapture, SqliteRows } from '../types';

// react-native-sqlite-storage (checked: 5.0.0, 6.0.1). The package entry exports only a factory,
// so the plugin loads `lib/sqlite.core.js`, which exports the `SQLitePlugin` (database) and
// `SQLitePluginTransaction` classes. Every statement, from `executeSql`, `transaction`,
// `readTransaction` and `sqlBatch`, in the callback or the promise style (`enablePromise`), is
// queued with `addStatement` and sent by `run`, which calls back per statement: the adapter
// reports from there. The public methods are patched only to name the call; `enablePromise`
// wraps whatever is on the prototype when the app calls it, which is after BKB started.

type Handler = (this: unknown, ...args: unknown[]) => unknown;

interface Entry {
  sql: unknown;
  success: Handler | null;
  error: Handler | null;
}

interface TransactionInfo {
  method: string;
  internal: boolean;
  transactionId: string | null;
}

interface StorageState {
  capture: SqliteCapture;
  connections: WeakMap<object, ConnectionHandle>;
  transactions: WeakMap<object, TransactionInfo>;
  entries: WeakMap<object, { method: string | null; params: unknown; skip: boolean }>;
  // The public method running now, which names the statements it queues.
  activeMethod: string | null;
  // True while BKB queues its own read, so the transaction is not reported.
  reading: boolean;
  executeSql: Method;
}

function resultRows(result: unknown): SqliteRows {
  const rows = field(result, 'rows');
  const raw = field(rows, 'raw');
  const list = typeof raw === 'function' ? (raw as () => unknown).call(rows) : [];
  return rowsFromObjects(Array.isArray(list) ? list : []);
}

function reader(state: StorageState, database: object) {
  return (statement: BkbReadStatement): Promise<SqliteRows> =>
    new Promise((resolve, reject) => {
      const previous = state.reading;
      state.reading = true;
      try {
        state.executeSql.call(
          database,
          statement.sql,
          statement.params,
          (result: unknown) => resolve(resultRows(result)),
          (error: unknown) => reject(new Error(describeError(error))),
        );
      } finally {
        state.reading = previous;
      }
    });
}

function connectionOf(state: StorageState, database: unknown): ConnectionHandle | null {
  if (!isObject(database)) return null;
  const known = state.connections.get(database);
  if (known) return known;
  const name = field(database, 'dbname');
  const handle = state.capture.opened(
    typeof name === 'string' ? name : '',
    reader(state, database),
  );
  state.connections.set(database, handle);
  return handle;
}

// Names the statements queued while the app's call runs.
function namedCall(state: StorageState, method: string) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const previous = state.activeMethod;
      state.activeMethod = method;
      try {
        return original.apply(this, args);
      } finally {
        state.activeMethod = previous;
      }
    };
}

function addTransactionCall(state: StorageState) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const transaction = args[0];
      safely(() => {
        if (!isObject(transaction)) return;
        const locked = field(transaction, 'txlock') === true;
        const readOnly = field(transaction, 'readOnly') === true;
        state.transactions.set(transaction, {
          method:
            state.activeMethod ??
            (locked ? 'transaction' : readOnly ? 'readTransaction' : 'executeSql'),
          internal: state.reading,
          transactionId: locked ? state.capture.newTransactionId() : null,
        });
      });
      return original.apply(this, args);
    };
}

// The constructor of a transaction without a lock queues `SELECT 1` before the transaction is
// added to its database; the app did not write it, so it is not reported.
function addStatementCall(state: StorageState) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const executes = field(this, 'executes');
      const before = Array.isArray(executes) ? executes.length : 0;
      const result = original.apply(this, args);
      safely(() => {
        const after = field(this, 'executes');
        if (!isObject(this) || !Array.isArray(after) || after.length <= before) return;
        const entry: unknown = after[after.length - 1];
        if (!isObject(entry)) return;
        const values = args[1];
        state.entries.set(entry, {
          method: state.activeMethod,
          params: Array.isArray(values) && values.length === 0 ? undefined : values,
          skip: !state.transactions.has(this) && field(this, 'txlock') !== true,
        });
      });
      return result;
    };
}

function reportEntry(state: StorageState, transaction: object, entry: Entry): void {
  const info = state.entries.get(entry);
  const owner = state.transactions.get(transaction);
  const connection = connectionOf(state, field(transaction, 'db'));
  if (!info || info.skip || !owner || owner.internal || !connection) return;
  const started = state.capture.begin(connection, {
    sql: entry.sql,
    params: info.params,
    method: info.method ?? owner.method,
    transactionId: owner.transactionId,
  });
  const { success, error } = entry;
  // A missing handler stays missing in effect: the library skips a missing success handler, and
  // treats a failure without an error handler as fatal to the transaction either way.
  entry.success = function (this: unknown, ...args: unknown[]) {
    const payload = args[1];
    state.capture.end(started, {
      rows: field(field(payload, 'rows'), 'length'),
      changes: field(payload, 'rowsAffected'),
      lastInsertRowId: field(payload, 'insertId'),
    });
    return success ? success.apply(this, args) : undefined;
  };
  entry.error = function (this: unknown, ...args: unknown[]) {
    state.capture.end(started, null, args[1]);
    return error ? error.apply(this, args) : undefined;
  };
}

function runCall(state: StorageState) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      safely(() => {
        const executes = field(this, 'executes');
        if (!isObject(this) || !Array.isArray(executes)) return;
        for (const entry of executes as Entry[])
          if (isObject(entry)) reportEntry(state, this, entry);
      });
      return original.apply(this, args);
    };
}

function afterCall(action: (database: unknown) => void) {
  return (original: Method): Method =>
    function (this: unknown, ...args: unknown[]) {
      const result = original.apply(this, args);
      safely(() => action(this));
      return result;
    };
}

function prototypeOf(module: unknown, name: string): object {
  const prototype = field(field(module, name), 'prototype');
  if (!isObject(prototype)) throw new Error('react-native-sqlite-storage has no ' + name + '.');
  return prototype;
}

function install(module: unknown, capture: SqliteCapture): () => void {
  const database = prototypeOf(module, 'SQLitePlugin');
  const transaction = prototypeOf(module, 'SQLitePluginTransaction');
  const executeSql = field(database, 'executeSql');
  if (typeof executeSql !== 'function') throw new Error('react-native-sqlite-storage changed.');
  const state: StorageState = {
    capture,
    connections: new WeakMap(),
    transactions: new WeakMap(),
    entries: new WeakMap(),
    activeMethod: null,
    reading: false,
    executeSql: executeSql as Method,
  };
  const close = (db: unknown) => {
    const handle = isObject(db) ? state.connections.get(db) : undefined;
    if (handle && isObject(db)) state.connections.delete(db);
    if (handle) capture.closed(handle);
  };
  return undoAll([
    patchMethod(
      database,
      'open',
      afterCall((db) => connectionOf(state, db)),
    ),
    patchMethod(database, 'close', afterCall(close)),
    ...['executeSql', 'transaction', 'readTransaction', 'sqlBatch'].map((name) =>
      patchMethod(database, name, namedCall(state, name)),
    ),
    patchMethod(database, 'addTransaction', addTransactionCall(state)),
    patchMethod(transaction, 'executeSql', namedCall(state, 'executeSql')),
    patchMethod(transaction, 'addStatement', addStatementCall(state)),
    patchMethod(transaction, 'run', runCall(state)),
  ]);
}

export const sqliteStorageAdapter: SqliteAdapter = {
  package: 'react-native-sqlite-storage',
  supports: (version) => Number(/^\d+/.exec(version)?.[0] ?? 0) >= 5,
  install,
};
