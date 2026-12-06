import { afterEach, beforeEach, expect, it } from 'vitest';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { sqliteResultSchema, sqliteTableSchema } from '../packages/protocol/src/diagnostics/sqlite';
import { copyDatabase } from '../packages/agent/src/sqlite/copy';
import {
  openCopy,
  quoteIdentifier,
  readRows,
  readSchema,
  toCell,
} from '../packages/agent/src/sqlite/read';
import { containerSandbox } from '../packages/agent/src/sqlite/simulator-sandbox';
import { temporaryFolder, walDatabase } from './sqlite-file-harness';

let sandbox: ReturnType<typeof temporaryFolder>;
let copies: ReturnType<typeof temporaryFolder>;
let app: DatabaseSync;

beforeEach(() => {
  sandbox = temporaryFolder('bkb-sqlite-app-');
  copies = temporaryFolder('bkb-sqlite-copy-');
  app = walDatabase(sandbox.path);
  app.exec(`
    CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL DEFAULT 'x', data BLOB, score REAL);
    CREATE INDEX notes_body ON notes(body);
    CREATE TABLE tags (name TEXT PRIMARY KEY, weight INTEGER) WITHOUT ROWID;
    CREATE VIEW long_notes AS SELECT id FROM notes WHERE length(body) > 10;
  `);
  const insert = app.prepare('INSERT INTO notes (body, data, score) VALUES (?, ?, ?)');
  for (let index = 0; index < 150; index += 1) insert.run('note ' + index, null, index / 2);
  app.prepare('INSERT INTO tags VALUES (?, ?)').run('b', 2);
  app.prepare('INSERT INTO tags VALUES (?, ?)').run('a', 9007199254740993n);
});

afterEach(() => {
  app.close();
  sandbox.remove();
  copies.remove();
});

async function copied(): Promise<DatabaseSync> {
  const destination = join(copies.path, 'copy.db');
  await copyDatabase(containerSandbox(sandbox.path), 'app.db', destination);
  return openCopy(destination);
}

it('reads a copy of a WAL database whose rows are only in its -wal file', async () => {
  expect(statSync(join(sandbox.path, 'app.db-wal')).size).toBeGreaterThan(
    statSync(join(sandbox.path, 'app.db')).size,
  );
  const db = await copied();
  try {
    const tables = readSchema(db);
    for (const table of tables) sqliteTableSchema.parse(table);
    expect(
      tables.map((table) => [table.name, table.type, table.withoutRowid, table.rowCount]),
    ).toEqual([
      ['long_notes', 'view', false, null],
      ['notes', 'table', false, 150],
      ['tags', 'table', true, 2],
    ]);
    const notes = tables.find((table) => table.name === 'notes');
    expect(notes?.indexes).toEqual(['notes_body']);
    expect(notes?.columns[0]).toEqual({
      name: 'id',
      type: 'INTEGER',
      notNull: false,
      primaryKey: 1,
      defaultValue: null,
    });
    expect(notes?.columns[1]).toMatchObject({ name: 'body', notNull: true, defaultValue: "'x'" });
  } finally {
    db.close();
  }
});

it('pages rows by rowid and says where the next page starts', async () => {
  const db = await copied();
  try {
    const first = sqliteResultSchema.parse(readRows(db, 'notes', 0, 100));
    expect(first).toMatchObject({ outcome: 'rows', offset: 0, nextOffset: 100 });
    if (first.outcome !== 'rows') throw new Error('expected rows');
    expect(first.columns).toEqual(['id', 'body', 'data', 'score']);
    expect(first.rows[0]).toEqual([1, { kind: 'text', value: 'note 0', length: 6 }, null, 0]);
    const last = readRows(db, 'notes', 100, 100);
    expect(last).toMatchObject({ outcome: 'rows', nextOffset: null });
    if (last.outcome === 'rows') expect(last.rows).toHaveLength(50);
  } finally {
    db.close();
  }
});

it('orders a WITHOUT ROWID table by its key and keeps integers beyond 2^53 exact', async () => {
  const db = await copied();
  try {
    const page = readRows(db, 'tags', 0, 10);
    if (page.outcome !== 'rows') throw new Error('expected rows');
    expect(page.rows).toEqual([
      [
        { kind: 'text', value: 'a', length: 1 },
        { kind: 'integer', value: '9007199254740993' },
      ],
      [{ kind: 'text', value: 'b', length: 1 }, 2],
    ]);
  } finally {
    db.close();
  }
});

it('refuses a table that is not in the database instead of running its name', async () => {
  const db = await copied();
  try {
    expect(readRows(db, 'notes; DROP TABLE notes', 0, 10)).toEqual({
      outcome: 'refused',
      reason: 'That table is not in this database.',
    });
  } finally {
    db.close();
  }
});

it('bounds cells: long text keeps its length, a BLOB shows its size and first bytes', () => {
  const long = 'x'.repeat(500);
  expect(toCell(long)).toEqual({ kind: 'text', value: 'x'.repeat(200), length: 500 });
  const blob = toCell(new Uint8Array(Array.from({ length: 40 }, (_, index) => index)));
  expect(blob).toMatchObject({ kind: 'blob', bytes: 40 });
  if (blob && typeof blob === 'object' && blob.kind === 'blob') expect(blob.hex).toHaveLength(64);
  expect(toCell(-12n)).toBe(-12);
  expect(toCell(-(2n ** 60n))).toEqual({ kind: 'integer', value: '-1152921504606846976' });
  expect(toCell(Number.POSITIVE_INFINITY)).toEqual({ kind: 'text', value: 'Infinity', length: 8 });
  expect(toCell(null)).toBeNull();
});

it('quotes identifiers by doubling their quotes', () => {
  expect(quoteIdentifier('a"b')).toBe('"a""b"');
});
