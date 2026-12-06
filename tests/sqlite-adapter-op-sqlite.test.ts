import { beforeEach, expect, it } from 'vitest';
import { opSqliteAdapter } from '../packages/plugins/sqlite/src/adapters/op-sqlite';
import { createCapture } from '../packages/plugins/sqlite/src/capture';
import { handleSqliteCommand } from '../packages/plugins/sqlite/src/commands';
import { trackOpSqlite } from '../packages/plugins/sqlite/src/index';
import { expectResult, openConnections, recordEvents, resetSqlite } from './sqlite-harness';
import { open, openAsync } from './sqlite-lookalikes/op-sqlite.js';

beforeEach(resetSqlite);

interface Transaction {
  execute: (query: string, params?: unknown[]) => Promise<unknown>;
}

// What the Babel plugin's wrap rule turns `open({ name: 'app.db' })` into.
async function setup() {
  const undo = opSqliteAdapter.install(null, createCapture('@op-engineering/op-sqlite'));
  const recorded = recordEvents();
  const db = trackOpSqlite(open({ name: 'app.db' }));
  await db.execute('CREATE TABLE todos (id INTEGER PRIMARY KEY, title TEXT)');
  return { undo, db, ...recorded };
}

it('reports execute, executeSync and executeRaw with their counts and returns their results', async () => {
  const { db, events, statements } = await setup();
  const inserted = await db.execute('INSERT INTO todos (title) VALUES (?)', ['Buy milk']);
  expect(inserted).toMatchObject({ rowsAffected: 1, insertId: 1 });
  expect(db.executeSync('SELECT * FROM todos').rows).toEqual([{ id: 1, title: 'Buy milk' }]);
  expect(await db.executeRaw('SELECT title FROM todos')).toEqual([['Buy milk']]);
  expect(events[0]).toMatchObject({
    kind: 'connection-opened',
    connection: { library: '@op-engineering/op-sqlite', name: '/data/app.db' },
  });
  expect(statements().slice(1)).toMatchObject([
    {
      method: 'execute',
      changes: 1,
      lastInsertRowId: 1,
      write: true,
      params: { text: '["Buy milk"]' },
    },
    { method: 'executeSync', rows: 1, write: false, params: null },
    { method: 'executeRaw', rows: 1 },
  ]);
});

it('gives a transaction one id, and rolls back with the same error', async () => {
  const { db, statements } = await setup();
  await db.transaction(async (tx: Transaction) => {
    await tx.execute('INSERT INTO todos (title) VALUES (?)', ['a']);
  });
  const failure = new Error('stop');
  const rejected = await db
    .transaction(async (tx: Transaction) => {
      await tx.execute('INSERT INTO todos (title) VALUES (?)', ['b']);
      throw failure;
    })
    .catch((error: unknown) => error);
  expect(rejected).toBe(failure);
  const reported = statements().slice(1);
  expect(reported.map((statement) => statement.sql)).toEqual([
    'BEGIN TRANSACTION;',
    'INSERT INTO todos (title) VALUES (?)',
    'COMMIT;',
    'BEGIN TRANSACTION;',
    'INSERT INTO todos (title) VALUES (?)',
    'ROLLBACK;',
  ]);
  const ids = reported.map((statement) => statement.transactionId);
  expect(new Set(ids.slice(0, 3)).size).toBe(1);
  expect(new Set(ids.slice(3)).size).toBe(1);
  expect(ids[0]).not.toBe(ids[3]);
  expect(ids.every(Boolean)).toBe(true);
});

it('reports each command of a batch, and a failed batch on every command', async () => {
  const { db, statements } = await setup();
  await db.executeBatch([
    ['INSERT INTO todos (title) VALUES (?)', ['a']],
    ['INSERT INTO todos (title) VALUES (?)', ['b']],
  ]);
  const failed = await db
    .executeBatch([['INSERT INTO missing VALUES (1)', []]])
    .catch((error: unknown) => error);
  expect(failed).toBeInstanceOf(Error);
  const [first, second, third] = statements().slice(1);
  expect(first).toMatchObject({ method: 'executeBatch', params: { text: '["a"]' }, error: null });
  expect(second?.transactionId).toBe(first?.transactionId);
  expect(third).toMatchObject({ method: 'executeBatch', error: (failed as Error).message });
  expect(third?.transactionId).not.toBe(first?.transactionId);
});

it('reports a prepared statement with its last bound parameters', async () => {
  const { db, statements } = await setup();
  const statement = db.prepareStatement('INSERT INTO todos (title) VALUES (?)');
  await statement.bind(['one']);
  await statement.execute();
  statement.bindSync(['two']);
  statement.executeSync();
  expect(statements().slice(1)).toMatchObject([
    { method: 'statement.execute', params: { text: '["one"]' }, changes: 1 },
    { method: 'statement.executeSync', params: { text: '["two"]' }, changes: 1 },
  ]);
});

it('tracks openAsync, reads through the connection and reports closing', async () => {
  const { statements } = await setup();
  const db = await trackOpSqlite(openAsync({ name: 'other.db' }));
  await db.execute('CREATE TABLE notes (body TEXT)');
  await db.execute('INSERT INTO notes VALUES (?)', ['hello']);
  const connectionId = openConnections()[1];
  const before = statements().length;
  const rows = expectResult(
    await handleSqliteCommand({
      operation: 'read-rows',
      connectionId,
      table: 'notes',
      offset: 0,
      limit: 5,
    }),
  );
  expect(rows).toMatchObject({ columns: ['body'], rows: [[{ kind: 'text', value: 'hello' }]] });
  expect(statements()).toHaveLength(before);
  db.close();
  expect(openConnections()).toHaveLength(1);
});

it('returns the connection untouched when the adapter is not installed', () => {
  const db = open({ name: 'plain.db' });
  const execute = db.execute;
  expect(trackOpSqlite(db)).toBe(db);
  expect(db.execute).toBe(execute);
  expect(opSqliteAdapter.supports('19.0.7')).toBe(true);
  expect(opSqliteAdapter.supports('9.0.0')).toBe(true);
  expect(opSqliteAdapter.supports('8.2.0')).toBe(false);
});
