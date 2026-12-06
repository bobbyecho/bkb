import { DatabaseSync } from 'node:sqlite';

// A stand-in for expo-sqlite 58.0.18 with the same JavaScript layer: `SQLiteDatabase` runs
// `runAsync`, `getFirstAsync`, `getAllAsync` and `getEachAsync` through `prepareAsync`, the
// statement's `executeAsync` and `finalizeAsync`, and transactions through `execAsync`. The native
// layer is node:sqlite. Each `createExpoSqlite()` makes subclasses, so a test patches its own
// prototypes.

function bindArgs(params) {
  if (params.length === 1 && Array.isArray(params[0])) return params[0];
  return params;
}

function runNative(statement, params) {
  const args = bindArgs(params);
  const columns = statement.columns().map((column) => column.name);
  if (columns.length)
    return { changes: 0, lastInsertRowId: 0, rows: statement.all(...args), columns };
  const result = statement.run(...args);
  return {
    changes: Number(result.changes),
    lastInsertRowId: Number(result.lastInsertRowid),
    rows: [],
    columns,
  };
}

function executeResult(outcome) {
  return {
    lastInsertRowId: outcome.lastInsertRowId,
    changes: outcome.changes,
    getFirstAsync: async () => outcome.rows[0] ?? null,
    getAllAsync: async () => outcome.rows,
    getFirstSync: () => outcome.rows[0] ?? null,
    getAllSync: () => outcome.rows,
    rows: outcome.rows,
  };
}

function raw(outcome) {
  return { ...outcome, rows: outcome.rows.map((row) => outcome.columns.map((name) => row[name])) };
}

class StatementBase {
  constructor(nativeDatabase, nativeStatement) {
    this.nativeDatabase = nativeDatabase;
    this.nativeStatement = nativeStatement;
  }
  async executeAsync(...params) {
    return executeResult(runNative(this.nativeStatement, params));
  }
  executeSync(...params) {
    return executeResult(runNative(this.nativeStatement, params));
  }
  async executeForRawResultAsync(...params) {
    return executeResult(raw(runNative(this.nativeStatement, params)));
  }
  executeForRawResultSync(...params) {
    return executeResult(raw(runNative(this.nativeStatement, params)));
  }
  async getColumnNamesAsync() {
    return this.nativeStatement.columns().map((column) => column.name);
  }
  async finalizeAsync() {
    this.finalized = true;
  }
  finalizeSync() {
    this.finalized = true;
  }
}

class DatabaseBase {
  constructor(databasePath, options, nativeDatabase) {
    this.databasePath = databasePath;
    this.options = options;
    this.nativeDatabase = nativeDatabase;
  }
  async execAsync(source) {
    this.nativeDatabase.exec(source);
  }
  execSync(source) {
    this.nativeDatabase.exec(source);
  }
  /** @returns {typeof StatementBase} */
  get Statement() {
    return this.constructor.Statement;
  }
  async prepareAsync(source) {
    return new this.Statement(this.nativeDatabase, this.nativeDatabase.prepare(source));
  }
  prepareSync(source) {
    return new this.Statement(this.nativeDatabase, this.nativeDatabase.prepare(source));
  }
  async runAsync(source, ...params) {
    const statement = await this.prepareAsync(source);
    try {
      return await statement.executeAsync(...params);
    } finally {
      await statement.finalizeAsync();
    }
  }
  async getFirstAsync(source, ...params) {
    const statement = await this.prepareAsync(source);
    try {
      return await (await statement.executeAsync(...params)).getFirstAsync();
    } finally {
      await statement.finalizeAsync();
    }
  }
  async getAllAsync(source, ...params) {
    const statement = await this.prepareAsync(source);
    try {
      return await (await statement.executeAsync(...params)).getAllAsync();
    } finally {
      await statement.finalizeAsync();
    }
  }
  async *getEachAsync(source, ...params) {
    const statement = await this.prepareAsync(source);
    try {
      for (const row of (await statement.executeAsync(...params)).rows) yield row;
    } finally {
      await statement.finalizeAsync();
    }
  }
  runSync(source, ...params) {
    const statement = this.prepareSync(source);
    try {
      return statement.executeSync(...params);
    } finally {
      statement.finalizeSync();
    }
  }
  getAllSync(source, ...params) {
    const statement = this.prepareSync(source);
    try {
      return statement.executeSync(...params).getAllSync();
    } finally {
      statement.finalizeSync();
    }
  }
  async withTransactionAsync(task) {
    try {
      await this.execAsync('BEGIN');
      await task();
      await this.execAsync('COMMIT');
    } catch (error) {
      await this.execAsync('ROLLBACK');
      throw error;
    }
  }
  withTransactionSync(task) {
    try {
      this.execSync('BEGIN');
      task();
      this.execSync('COMMIT');
    } catch (error) {
      this.execSync('ROLLBACK');
      throw error;
    }
  }
  async closeAsync() {
    this.nativeDatabase.close();
  }
  closeSync() {
    this.nativeDatabase.close();
  }
}

export function createExpoSqlite() {
  class SQLiteStatement extends StatementBase {}
  class SQLiteDatabase extends DatabaseBase {}
  SQLiteDatabase.Statement = SQLiteStatement;
  const open = (name) => new SQLiteDatabase(name, {}, new DatabaseSync(':memory:'));
  return {
    SQLiteDatabase,
    SQLiteStatement,
    openDatabaseAsync: async (name) => open(name),
    openDatabaseSync: open,
  };
}
