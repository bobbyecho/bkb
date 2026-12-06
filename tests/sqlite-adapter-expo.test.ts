import { beforeEach, expect, it } from 'vitest';
import { expoSqliteAdapter } from '../packages/plugins/sqlite/src/adapters/expo-sqlite';
import { createCapture } from '../packages/plugins/sqlite/src/capture';
import { handleSqliteCommand } from '../packages/plugins/sqlite/src/commands';
import {
  expectResult,
  methodOf,
  openConnections,
  recordEvents,
  resetSqlite,
} from './sqlite-harness';
import { createExpoSqlite } from './sqlite-lookalikes/expo-sqlite.js';

beforeEach(resetSqlite);

async function setup() {
  const library = createExpoSqlite();
  const undo = expoSqliteAdapter.install(library, createCapture('expo-sqlite'));
  const recorded = recordEvents();
  const db = await library.openDatabaseAsync('app.db');
  await db.execAsync('CREATE TABLE todos (id INTEGER PRIMARY KEY, title TEXT, done INTEGER)');
  return { library, undo, db, ...recorded };
}

it('reports each call once with its counts, and returns what the library returned', async () => {
  const { db, events, statements } = await setup();
  const inserted = await db.runAsync('INSERT INTO todos (title) VALUES (?)', 'Buy milk');
  expect(inserted).toMatchObject({ changes: 1, lastInsertRowId: 1 });
  const rows: unknown = await db.getAllAsync('SELECT * FROM todos WHERE done IS ?', [null]);
  expect(rows).toEqual([{ id: 1, title: 'Buy milk', done: null }]);
  expect(await db.getFirstAsync('SELECT title FROM todos')).toEqual({ title: 'Buy milk' });
  expect(events[0]).toMatchObject({
    kind: 'connection-opened',
    connection: { library: 'expo-sqlite', name: 'app.db' },
  });
  const [create, insert, select, first] = statements();
  expect(statements()).toHaveLength(4);
  expect(create).toMatchObject({ method: 'execAsync', write: true, params: null });
  expect(insert).toMatchObject({
    method: 'runAsync',
    changes: 1,
    lastInsertRowId: 1,
    write: true,
    error: null,
    transactionId: null,
    params: { status: 'available', text: '"Buy milk"' },
  });
  expect(select).toMatchObject({ method: 'getAllAsync', rows: 1, write: false });
  expect(first).toMatchObject({ method: 'getFirstAsync', rows: 1 });
  expect(insert?.durationMs).toBeGreaterThanOrEqual(0);
});

it('passes errors through unchanged and reports them, sync and async', async () => {
  const { db, statements } = await setup();
  const failure = await db
    .runAsync('INSERT INTO missing VALUES (1)')
    .catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(Error);
  expect((failure as Error).message).toMatch(/no such table: missing/);
  let thrown: unknown;
  try {
    db.runSync('UPDATE missing SET a = 1');
  } catch (error) {
    thrown = error;
  }
  expect((thrown as Error).message).toMatch(/no such table: missing/);
  const [, asyncFailure, syncFailure] = statements();
  expect(asyncFailure).toMatchObject({ method: 'runAsync', error: (failure as Error).message });
  expect(syncFailure).toMatchObject({ method: 'runSync', error: (thrown as Error).message });
  expect(asyncFailure?.changes).toBeNull();
});

it('gives the statements of a transaction one id', async () => {
  const { db, statements } = await setup();
  await db.withTransactionAsync(async () => {
    await db.runAsync('INSERT INTO todos (title) VALUES (?)', 'a');
    await db.runAsync('INSERT INTO todos (title) VALUES (?)', 'b');
  });
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM todos WHERE title = ?', 'a');
  });
  await db.runAsync('UPDATE todos SET done = 1');
  const reported = statements().slice(1);
  expect(reported.map((statement) => statement.sql)).toEqual([
    'BEGIN',
    'INSERT INTO todos (title) VALUES (?)',
    'INSERT INTO todos (title) VALUES (?)',
    'COMMIT',
    'BEGIN',
    'DELETE FROM todos WHERE title = ?',
    'COMMIT',
    'UPDATE todos SET done = 1',
  ]);
  const first = reported[0]?.transactionId;
  const second = reported[4]?.transactionId;
  expect(first).toBeTruthy();
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
  expect(reported.slice(0, 4).every((statement) => statement.transactionId === first)).toBe(true);
  expect(reported.slice(4, 7).every((statement) => statement.transactionId === second)).toBe(true);
  expect(reported[7]?.transactionId).toBeNull();
});

it('reports prepared statements, getEach and the sync twins under the method the app called', async () => {
  const { db, statements } = await setup();
  const statement = await db.prepareAsync('INSERT INTO todos (title) VALUES ($title)');
  await statement.executeAsync({ $title: 'one' });
  await statement.executeAsync({ $title: 'two' });
  await statement.finalizeAsync();
  const seen: unknown[] = [];
  for await (const row of db.getEachAsync('SELECT title FROM todos')) seen.push(row);
  expect(seen).toEqual([{ title: 'one' }, { title: 'two' }]);
  expect(db.getAllSync('SELECT * FROM todos')).toHaveLength(2);
  db.execSync('DELETE FROM todos');
  expect(
    statements()
      .slice(1)
      .map((reported) => reported.method),
  ).toEqual([
    'statement.executeAsync',
    'statement.executeAsync',
    'getEachAsync',
    'getAllSync',
    'execSync',
  ]);
  expect(statements()[1]).toMatchObject({
    sql: 'INSERT INTO todos (title) VALUES ($title)',
    changes: 1,
    params: { text: '{"$title":"one"}' },
  });
});

it('reads through the app without reporting its own statements, and reports closing', async () => {
  const { db, statements, events } = await setup();
  await db.runAsync('INSERT INTO todos (title) VALUES (?)', 'Buy milk');
  const before = statements().length;
  const [connectionId] = openConnections();
  const schema = expectResult(
    await handleSqliteCommand({ operation: 'read-schema', connectionId }),
  );
  expect(schema).toMatchObject({ outcome: 'schema', tables: [{ name: 'todos', rowCount: 1 }] });
  const rows = expectResult(
    await handleSqliteCommand({
      operation: 'read-rows',
      connectionId,
      table: 'todos',
      offset: 0,
      limit: 10,
    }),
  );
  expect(rows).toMatchObject({
    columns: ['id', 'title', 'done'],
    rows: [[1, { kind: 'text', value: 'Buy milk', length: 8 }, null]],
    nextOffset: null,
  });
  expect(statements()).toHaveLength(before);
  await db.closeAsync();
  expect(events.at(-1)).toMatchObject({ kind: 'connection-closed', connectionId });
  expect(openConnections()).toEqual([]);
});

it('leaves the library as it was after the undo, and supports expo-sqlite 14 and later', async () => {
  const { library, undo } = await setup();
  const patched = methodOf(library.SQLiteDatabase.prototype, 'runAsync');
  undo();
  expect(methodOf(library.SQLiteDatabase.prototype, 'runAsync')).not.toBe(patched);
  // The original is the shared base method every fresh look-alike inherits.
  expect(methodOf(library.SQLiteDatabase.prototype, 'runAsync')).toBe(
    methodOf(createExpoSqlite().SQLiteDatabase.prototype, 'runAsync'),
  );
  expect(expoSqliteAdapter.supports('58.0.18')).toBe(true);
  expect(expoSqliteAdapter.supports('14.0.6')).toBe(true);
  expect(expoSqliteAdapter.supports('13.4.0')).toBe(false);
  expect(() => expoSqliteAdapter.install({}, createCapture('expo-sqlite'))).toThrow();
});
