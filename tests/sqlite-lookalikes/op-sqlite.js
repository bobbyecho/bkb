import { DatabaseSync } from 'node:sqlite';

// A stand-in for @op-engineering/op-sqlite 19.0.7: `open()` returns a plain object whose
// `transaction()` runs BEGIN, the statements and COMMIT through the same object's `executeSync`
// and `execute`, as `enhanceDB` does. The native layer is node:sqlite.

function run(native, query, params = []) {
  const statement = native.prepare(query);
  const columnNames = statement.columns().map((column) => column.name);
  if (columnNames.length)
    return { rows: statement.all(...params), rowsAffected: 0, insertId: undefined, columnNames };
  const result = statement.run(...params);
  return {
    rows: [],
    rowsAffected: Number(result.changes),
    insertId: Number(result.lastInsertRowid),
    columnNames,
  };
}

function prepared(native, query) {
  let bound = [];
  return {
    bindSync: (params) => {
      bound = params;
    },
    bind: async (params) => {
      bound = params;
    },
    execute: async () => run(native, query, bound),
    executeSync: () => run(native, query, bound),
  };
}

function runTransaction(enhanced) {
  return async (fn) => {
    let finalized = false;
    const commit = () => {
      finalized = true;
      return enhanced.executeSync('COMMIT;');
    };
    const rollback = () => {
      finalized = true;
      return enhanced.executeSync('ROLLBACK;');
    };
    try {
      enhanced.executeSync('BEGIN TRANSACTION;');
      await fn({ execute: (query, params) => enhanced.execute(query, params), commit, rollback });
      if (!finalized) commit();
    } catch (error) {
      if (!finalized) rollback();
      throw error;
    }
  };
}

export function open(params) {
  const native = new DatabaseSync(':memory:');
  const enhanced = {
    getDbPath: () => '/data/' + params.name,
    close: () => native.close(),
    execute: async (query, values) => run(native, query, values),
    executeAsync: async (query, values) => run(native, query, values),
    executeSync: (query, values) => run(native, query, values),
    executeRaw: async (query, values) => {
      const result = run(native, query, values);
      return result.rows.map((row) => result.columnNames.map((name) => row[name]));
    },
    executeBatch: async (commands) => {
      native.exec('BEGIN');
      try {
        let rowsAffected = 0;
        for (const [query, values] of commands)
          rowsAffected += run(native, query, values).rowsAffected;
        native.exec('COMMIT');
        return { rowsAffected };
      } catch (error) {
        native.exec('ROLLBACK');
        throw error;
      }
    },
    prepareStatement: (query) => prepared(native, query),
    transaction: (fn) => runTransaction(enhanced)(fn),
  };
  return enhanced;
}

export const openAsync = async (params) => open(params);
