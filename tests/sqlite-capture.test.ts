import { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, it } from 'vitest';
import { SQLITE_STATEMENT_CHARACTERS } from '../packages/protocol/src/sqlite-provider';
import { createCapture } from '../packages/plugins/sqlite/src/capture';
import { droppedSqliteEvents } from '../packages/plugins/sqlite/src/hub';
import { recordEvents, resetSqlite, sqliteConnection } from './sqlite-harness';

beforeEach(resetSqlite);

const nothing = () => ({});

function setup() {
  const capture = createCapture('test-library');
  const connection = sqliteConnection(new DatabaseSync(':memory:'));
  return { capture, connection, ...recordEvents() };
}

it('returns what the call returned and throws what it threw, sync and async', async () => {
  const { capture, connection, statements } = setup();
  const value = { id: 1 };
  expect(
    capture.observe(connection, { sql: 'SELECT 1', method: 'run' }, () => value, nothing),
  ).toBe(value);
  const failure = new Error('constraint failed');
  expect(() =>
    capture.observe(
      connection,
      { sql: 'INSERT', method: 'run' },
      () => {
        throw failure;
      },
      nothing,
    ),
  ).toThrow(failure);
  await expect(
    capture.observe(
      connection,
      { sql: 'SELECT 2', method: 'get' },
      () => Promise.resolve(value),
      nothing,
    ),
  ).resolves.toBe(value);
  await expect(
    capture.observe(
      connection,
      { sql: 'DELETE', method: 'get' },
      () => Promise.reject(failure),
      nothing,
    ),
  ).rejects.toBe(failure);
  expect(statements().map((statement) => statement.error)).toEqual([
    null,
    'constraint failed',
    null,
    'constraint failed',
  ]);
});

it('counts a failure inside the adapter as a drop and never throws it into the app', () => {
  const { capture, connection, statements } = setup();
  const result = capture.observe(
    connection,
    { sql: 'SELECT 1', method: undefined as unknown as string },
    () => 'kept',
    () => {
      throw new Error('summary failed');
    },
  );
  expect(result).toBe('kept');
  expect(statements()).toEqual([]);
  expect(droppedSqliteEvents()).toBe(1);
  const counted = capture.observe(
    connection,
    { sql: 'SELECT 1', method: 'run' },
    () => 'kept',
    () => {
      throw new Error('summary failed');
    },
  );
  expect(counted).toBe('kept');
  expect(statements()).toMatchObject([{ rows: null, changes: null, error: null }]);
});

it('cuts long statement text and marks it, and keeps writes known by their changes', () => {
  const { capture, connection, statements } = setup();
  const long = 'SELECT ' + "'x', ".repeat(2000) + '1';
  capture.observe(connection, { sql: long, method: 'run' }, () => null, nothing);
  capture.observe(
    connection,
    { sql: 'PRAGMA user_version = 2', method: 'run' },
    () => null,
    () => ({
      changes: 1,
    }),
  );
  const [cut, pragma] = statements();
  expect(cut?.sql).toHaveLength(SQLITE_STATEMENT_CHARACTERS);
  expect(cut?.sqlTruncated).toBe(true);
  expect(pragma).toMatchObject({ write: true, changes: 1 });
});
