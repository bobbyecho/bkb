import { beforeEach, expect, it } from 'vitest';
import { sqliteStorageAdapter } from '../packages/plugins/sqlite/src/adapters/sqlite-storage';
import { createCapture } from '../packages/plugins/sqlite/src/capture';
import { handleSqliteCommand } from '../packages/plugins/sqlite/src/commands';
import { expectResult, openConnections, recordEvents, resetSqlite, settle } from './sqlite-harness';
import { createCore, enablePromise } from './sqlite-lookalikes/sqlite-storage.js';

beforeEach(resetSqlite);

let databaseCount = 0;

type Callback = (...args: never[]) => unknown;
// The database methods of the look-alike, which TypeScript cannot see on its prototype.
interface StorageDatabase {
  executeSql: (sql: string, values: unknown[], success?: Callback, error?: Callback) => unknown;
  transaction: (fn: Callback, error?: Callback, success?: Callback) => unknown;
  readTransaction: (fn: Callback, error?: Callback, success?: Callback) => unknown;
  sqlBatch: (statements: unknown[][], success?: Callback, error?: Callback) => unknown;
  close: () => unknown;
}

async function setup({ promises = false } = {}) {
  const core = createCore();
  sqliteStorageAdapter.install(core, createCapture('react-native-sqlite-storage'));
  // The app calls enablePromise after BKB started, as in a real app.
  if (promises) enablePromise(core);
  const recorded = recordEvents();
  databaseCount += 1;
  const db = new core.SQLiteFactory().openDatabase({
    name: 'app-' + databaseCount + '.db',
  }) as unknown as StorageDatabase;
  await settle();
  db.executeSql('CREATE TABLE todos (id INTEGER PRIMARY KEY, title TEXT)', []);
  await settle();
  return { core, db, ...recorded };
}

it('reports executeSql in the callback style without the library-made SELECT 1', async () => {
  const { db, events, statements } = await setup();
  const results: unknown[] = [];
  db.executeSql('INSERT INTO todos (title) VALUES (?)', ['Buy milk'], (result: unknown) =>
    results.push(result),
  );
  await settle();
  db.executeSql('SELECT * FROM todos', [], (result: { rows: { length: number } }) =>
    results.push(result.rows.length),
  );
  await settle();
  expect(results[0]).toMatchObject({ rowsAffected: 1, insertId: 1 });
  expect(results[1]).toBe(1);
  expect(events[0]).toMatchObject({ kind: 'connection-opened', connection: { name: 'app-1.db' } });
  expect(statements().map((statement) => statement.sql)).not.toContain('SELECT 1');
  expect(statements().slice(1)).toMatchObject([
    { method: 'executeSql', changes: 1, lastInsertRowId: 1, write: true, transactionId: null },
    { method: 'executeSql', rows: 1, write: false, params: null },
  ]);
});

it('gives a transaction one id and reports a failure with the error the app gets', async () => {
  const { db, statements } = await setup();
  db.transaction((tx: { executeSql: (sql: string, values: unknown[]) => void }) => {
    tx.executeSql('INSERT INTO todos (title) VALUES (?)', ['a']);
    tx.executeSql('INSERT INTO todos (title) VALUES (?)', ['b']);
  });
  await settle();
  let received: { message?: string } | undefined;
  db.transaction(
    (tx: { executeSql: (sql: string, values: unknown[]) => void }) =>
      tx.executeSql('INSERT INTO missing VALUES (1)', []),
    (error: { message?: string }) => (received = error),
  );
  await settle(40);
  const reported = statements().slice(1);
  expect(reported.map((statement) => [statement.method, statement.sql])).toEqual([
    ['transaction', 'BEGIN'],
    ['executeSql', 'INSERT INTO todos (title) VALUES (?)'],
    ['executeSql', 'INSERT INTO todos (title) VALUES (?)'],
    ['transaction', 'COMMIT'],
    ['transaction', 'BEGIN'],
    ['executeSql', 'INSERT INTO missing VALUES (1)'],
    ['transaction', 'ROLLBACK'],
  ]);
  expect(new Set(reported.slice(0, 4).map((statement) => statement.transactionId)).size).toBe(1);
  expect(reported[4]?.transactionId).not.toBe(reported[0]?.transactionId);
  expect(received?.message).toMatch(/no such table: missing/);
  expect(reported[5]?.error).toBe(received?.message);
});

it('reports the promise style, sqlBatch and readTransaction', async () => {
  const { db, statements } = await setup({ promises: true });
  const [result] = (await db.executeSql('INSERT INTO todos (title) VALUES (?)', ['p'])) as [
    { insertId: number },
  ];
  expect(result.insertId).toBe(1);
  await db.sqlBatch([
    ['INSERT INTO todos (title) VALUES (?)', ['q']],
    ['DELETE FROM todos WHERE title = ?', ['p']],
  ]);
  await db.readTransaction((tx: { executeSql: (sql: string, values: unknown[]) => unknown }) => {
    void tx.executeSql('SELECT count(*) AS n FROM todos', []);
  });
  await settle();
  expect(
    statements()
      .slice(1)
      .map((statement) => [statement.method, statement.sql]),
  ).toEqual([
    ['executeSql', 'INSERT INTO todos (title) VALUES (?)'],
    ['sqlBatch', 'BEGIN'],
    ['sqlBatch', 'INSERT INTO todos (title) VALUES (?)'],
    ['sqlBatch', 'DELETE FROM todos WHERE title = ?'],
    ['sqlBatch', 'COMMIT'],
    ['executeSql', 'SELECT count(*) AS n FROM todos'],
  ]);
  expect(statements().at(-1)?.transactionId).toBeNull();
});

it('reads through the database without reporting its own statements', async () => {
  const { db, statements } = await setup();
  db.executeSql('INSERT INTO todos (title) VALUES (?)', ['Buy milk']);
  await settle();
  const before = statements().length;
  const connectionId = openConnections()[0];
  const schema = expectResult(
    await handleSqliteCommand({ operation: 'read-schema', connectionId }),
  );
  expect(schema).toMatchObject({
    tables: [{ name: 'todos', rowCount: 1, columns: [{ name: 'id' }, { name: 'title' }] }],
  });
  const rows = expectResult(
    await handleSqliteCommand({
      operation: 'read-rows',
      connectionId,
      table: 'todos',
      offset: 0,
      limit: 5,
    }),
  );
  expect(rows).toMatchObject({
    rows: [[1, { kind: 'text', value: 'Buy milk' }]],
    nextOffset: null,
  });
  expect(statements()).toHaveLength(before);
  db.close();
  expect(openConnections()).toEqual([]);
  expect(sqliteStorageAdapter.supports('6.0.1')).toBe(true);
  expect(sqliteStorageAdapter.supports('5.0.0')).toBe(true);
  expect(sqliteStorageAdapter.supports('4.1.0')).toBe(false);
});
