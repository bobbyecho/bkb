import { DatabaseSync } from 'node:sqlite';
import { setTimeout } from 'node:timers';

// A stand-in for react-native-sqlite-storage 6.0.1. `createCore()` mirrors lib/sqlite.core.js:
// every statement is queued with `SQLitePluginTransaction.addStatement` and sent in a batch by
// `run`, which calls each statement's handler with `(tx, payload)`; a transaction with a lock
// adds BEGIN and COMMIT or ROLLBACK, one without adds `SELECT 1`. `enablePromise` mirrors the
// promise runtime of sqlite.js. The native layer is node:sqlite, answering on a later tick.

const natives = new Map();

function nativeBatch(dbname, executes, success) {
  const native = natives.get(dbname);
  const results = executes.map(({ sql, params }) => {
    try {
      const statement = native.prepare(sql);
      const columns = statement.columns();
      if (columns.length) return { type: 'success', result: { rows: statement.all(...params) } };
      const ran = statement.run(...params);
      return {
        type: 'success',
        result: { rowsAffected: Number(ran.changes), insertId: Number(ran.lastInsertRowid) },
      };
    } catch (error) {
      return { type: 'error', result: { message: error.message, code: 0 } };
    }
  });
  setTimeout(() => success(results), 0);
}

function transactionClass() {
  function SQLitePluginTransaction(db, fn, error, success, txlock, readOnly) {
    Object.assign(this, { db, fn, error, success, txlock, readOnly, executes: [] });
    if (txlock)
      this.addStatement('BEGIN', [], null, (tx, err) => {
        throw new Error('unable to begin transaction: ' + err.message);
      });
    else this.addStatement('SELECT 1', [], null, null);
  }
  Object.assign(SQLitePluginTransaction.prototype, {
    start() {
      try {
        this.fn(this);
        this.run();
      } catch (err) {
        this.db.lock.inProgress = false;
        this.db.startNextTransaction();
        if (this.error) this.error(err);
      }
    },
    executeSql(sql, values, success, error) {
      if (this.readOnly && /^\s*(?:INSERT|UPDATE|DELETE)/i.test(sql)) {
        this.handleStatementFailure(error, { message: 'invalid sql for a read-only transaction' });
        return;
      }
      this.addStatement(
        sql,
        values,
        (t, r) => success && success(t, r),
        (t, e) => (error ? error(e) : undefined),
      );
    },
    addStatement(sql, values, success, error) {
      this.executes.push({ success, error, sql: String(sql), params: values || [] });
    },
    handleStatementSuccess(handler, response) {
      if (!handler) return;
      const rows = response.rows || [];
      const payload = {
        rows: { item: (i) => rows[i], raw: () => rows.slice(), length: rows.length },
        rowsAffected: response.rowsAffected || 0,
        insertId: response.insertId || undefined,
      };
      handler(this, payload);
    },
    handleStatementFailure(handler, response) {
      if (!handler)
        throw new Error('a statement with no error handler failed: ' + response.message);
      if (handler(this, response) !== false)
        throw new Error('a statement error callback did not return false: ' + response.message);
    },
  });
  return SQLitePluginTransaction;
}

function addRunning(SQLitePluginTransaction) {
  Object.assign(SQLitePluginTransaction.prototype, {
    run() {
      const batch = this.executes;
      this.executes = [];
      let waiting = batch.length;
      let failure = null;
      const handlerFor = (index, ok) => (response) => {
        if (!failure) {
          try {
            if (ok) this.handleStatementSuccess(batch[index].success, response);
            else this.handleStatementFailure(batch[index].error, response);
          } catch {
            // The library only logs a callback that throws.
          }
          if (!ok) failure = response;
        }
        if (--waiting === 0) {
          if (failure) this.abort(failure);
          else if (this.executes.length > 0) this.run();
          else this.finish();
        }
      };
      nativeBatch(this.db.dbname, batch, (results) =>
        results.forEach((r, i) => handlerFor(i, r.type === 'success')(r.result)),
      );
    },
    abort(failure) {
      if (this.finalized) return;
      this.finalized = true;
      const done = () => {
        this.db.lock.inProgress = false;
        this.db.startNextTransaction();
        if (this.error) this.error(failure);
      };
      if (!this.txlock) return done();
      this.addStatement('ROLLBACK', [], done, done);
      this.run();
    },
    finish() {
      if (this.finalized) return;
      this.finalized = true;
      const done = () => {
        this.db.lock.inProgress = false;
        this.db.startNextTransaction();
        if (this.success) this.success();
      };
      if (!this.txlock) return done();
      this.addStatement('COMMIT', [], done, done);
      this.run();
    },
  });
}

function pluginClass(SQLitePluginTransaction) {
  function SQLitePlugin(openargs, ok) {
    this.dbname = openargs.name;
    this.lock = { queue: [], inProgress: false };
    this.open(ok);
  }
  Object.assign(SQLitePlugin.prototype, {
    open(success) {
      natives.set(this.dbname, natives.get(this.dbname) ?? new DatabaseSync(':memory:'));
      if (success) setTimeout(() => success(this), 0);
    },
    close(success) {
      natives.delete(this.dbname);
      if (success) setTimeout(success, 0);
    },
    addTransaction(t) {
      this.lock.queue.push(t);
      this.startNextTransaction();
    },
    startNextTransaction() {
      setTimeout(() => {
        if (this.lock.queue.length && !this.lock.inProgress) {
          this.lock.inProgress = true;
          this.lock.queue.shift().start();
        }
      }, 0);
    },
    transaction(fn, error, success) {
      this.addTransaction(new SQLitePluginTransaction(this, fn, error, success, true, false));
    },
    readTransaction(fn, error, success) {
      this.addTransaction(new SQLitePluginTransaction(this, fn, error, success, false, true));
    },
    executeSql(statement, params, success, error) {
      const fn = (tx) =>
        tx.addStatement(
          statement,
          params,
          (t, r) => success && success(r),
          (t, e) => (error ? error(e) : undefined),
        );
      this.addTransaction(new SQLitePluginTransaction(this, fn, null, null, false, false));
    },
    sqlBatch(statements, success, error) {
      const fn = (tx) => statements.forEach((st) => tx.addStatement(st[0], st[1], null, null));
      this.addTransaction(new SQLitePluginTransaction(this, fn, error, success, true, false));
    },
  });
  return SQLitePlugin;
}

export function createCore() {
  const SQLitePluginTransaction = transactionClass();
  addRunning(SQLitePluginTransaction);
  const SQLitePlugin = pluginClass(SQLitePluginTransaction);
  function SQLiteFactory() {}
  SQLiteFactory.prototype.openDatabase = (args, ok) => new SQLitePlugin(args, ok);
  return { SQLiteFactory, SQLitePluginTransaction, SQLitePlugin };
}

// The promise runtime of sqlite.js: wraps whatever is on the prototype when it is called.
const PROMISE_METHODS = [
  ['SQLitePlugin', 'transaction', false, true],
  ['SQLitePlugin', 'readTransaction', false, true],
  ['SQLitePlugin', 'executeSql', true, false],
  ['SQLitePlugin', 'sqlBatch', false, false],
  ['SQLitePlugin', 'close', false, false],
  ['SQLitePluginTransaction', 'executeSql', true, false],
];

export function enablePromise(core) {
  for (const [owner, name, padArgs, reverse] of PROMISE_METHODS) {
    const original = core[owner].prototype[name];
    core[owner].prototype[name] = function (...args) {
      if (padArgs && args.length === 1) args.push([]);
      return new Promise((resolve, reject) => {
        const success = (...values) => resolve(values);
        const error = (err) => {
          reject(err);
          return false;
        };
        original.call(this, ...args, reverse ? error : success, reverse ? success : error);
      });
    };
  }
}
