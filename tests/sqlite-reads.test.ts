import { beforeEach, expect, it } from 'vitest';
import { MAX_PLUGIN_RESULT_CHARACTERS } from '../packages/protocol/src/plugin-channels';
import { encodeCell } from '../packages/plugins/sqlite/src/cells';
import { handleSqliteCommand } from '../packages/plugins/sqlite/src/commands';
import { fitRows } from '../packages/plugins/sqlite/src/reads';
import {
  pageRowsStatement,
  quoteIdentifier,
  tableInfoStatement,
} from '../packages/plugins/sqlite/src/read-statements';
import { transactionStep, writesData } from '../packages/plugins/sqlite/src/sql-text';
import { expectResult, memoryDatabase, resetSqlite, sqliteConnection } from './sqlite-harness';

beforeEach(resetSqlite);

const HOSTILE = 'we"ird; DROP TABLE todos; --';

function readRows(connectionId: string, table: string, offset = 0, limit = 100) {
  return handleSqliteCommand({ operation: 'read-rows', connectionId, table, offset, limit });
}

it('quotes table names as identifiers, so a hostile name reads its own table and nothing else', async () => {
  expect(quoteIdentifier('a"b')).toBe('"a""b"');
  expect(tableInfoStatement(HOSTILE).sql).toBe(
    'PRAGMA table_info("we""ird; DROP TABLE todos; --")',
  );
  expect(pageRowsStatement('t', ['a', 'b"c'], 10, 20)).toEqual({
    sql: 'SELECT * FROM "t" ORDER BY "a", "b""c" LIMIT ? OFFSET ?',
    params: [10, 20],
  });
  const database = memoryDatabase(
    `CREATE TABLE todos (id INTEGER PRIMARY KEY); INSERT INTO todos VALUES (1);
     CREATE TABLE ${quoteIdentifier(HOSTILE)} (v TEXT); INSERT INTO ${quoteIdentifier(HOSTILE)} VALUES ('x');`,
  );
  const { connectionId } = sqliteConnection(database);
  const rows = expectResult(await readRows(connectionId, HOSTILE));
  expect(rows).toMatchObject({ columns: ['v'], rows: [[{ kind: 'text', value: 'x', length: 1 }]] });
  expect(database.prepare('SELECT count(*) AS n FROM todos').get()).toEqual({ n: 1 });
});

it('refuses unknown connections, unknown tables and anything that is not a structured read', async () => {
  const { connectionId } = sqliteConnection(memoryDatabase('CREATE TABLE todos (id INTEGER)'));
  expect(await readRows(connectionId, 'todos; DELETE FROM todos')).toMatchObject({
    outcome: 'refused',
    reason: 'There is no table or view named "todos; DELETE FROM todos".',
  });
  expect(await readRows('c999', 'todos')).toMatchObject({ outcome: 'refused' });
  expect(handleSqliteCommand({ operation: 'execute', sql: 'DELETE FROM todos' })).toMatchObject({
    outcome: 'refused',
  });
  expect(
    handleSqliteCommand({
      operation: 'read-rows',
      connectionId,
      table: 'todos',
      offset: 0,
      limit: 101,
    }),
  ).toMatchObject({
    outcome: 'refused',
  });
  expect(handleSqliteCommand({ operation: 'resync' })).toEqual({ outcome: 'done' });
});

it('describes tables and views and orders rows by rowid or the primary key', async () => {
  const database = memoryDatabase(`
    CREATE TABLE pairs (b TEXT, a INTEGER NOT NULL DEFAULT 7, PRIMARY KEY (a, b)) WITHOUT ROWID;
    INSERT INTO pairs VALUES ('z', 2), ('y', 1), ('x', 2);
    CREATE TABLE log (msg TEXT); CREATE INDEX log_msg ON log (msg);
    INSERT INTO log VALUES ('second'); INSERT INTO log VALUES ('first');
    UPDATE log SET msg = 'later' WHERE rowid = 1;
    CREATE VIEW recent AS SELECT msg FROM log;`);
  const { connectionId } = sqliteConnection(database);
  const schema = expectResult(
    await handleSqliteCommand({ operation: 'read-schema', connectionId }),
  );
  expect(schema).toMatchObject({
    tables: [
      { name: 'log', type: 'table', withoutRowid: false, indexes: ['log_msg'], rowCount: 2 },
      {
        name: 'pairs',
        withoutRowid: true,
        rowCount: 3,
        columns: [
          // A WITHOUT ROWID table's primary key columns are NOT NULL.
          { name: 'b', type: 'TEXT', notNull: true, primaryKey: 2, defaultValue: null },
          { name: 'a', type: 'INTEGER', notNull: true, primaryKey: 1, defaultValue: '7' },
        ],
      },
      { name: 'recent', type: 'view', rowCount: null, indexes: [] },
    ],
  });
  const pairs = expectResult(await readRows(connectionId, 'pairs'));
  expect(pairs).toMatchObject({
    rows: [
      [{ value: 'y' }, 1],
      [{ value: 'x' }, 2],
      [{ value: 'z' }, 2],
    ],
  });
  const log = expectResult(await readRows(connectionId, 'log'));
  expect(log).toMatchObject({ rows: [[{ value: 'later' }], [{ value: 'first' }]] });
  expect(expectResult(await readRows(connectionId, 'recent'))).toMatchObject({ columns: ['msg'] });
});

it('encodes cells: cut text with its length, big integers as text and BLOBs as size and hex', () => {
  const long = 'x'.repeat(250);
  expect(encodeCell(long)).toEqual({ kind: 'text', value: 'x'.repeat(200), length: 250 });
  expect(encodeCell(2n ** 63n - 1n)).toEqual({ kind: 'integer', value: '9223372036854775807' });
  expect(encodeCell(-(2n ** 63n))).toEqual({ kind: 'integer', value: '-9223372036854775808' });
  expect(encodeCell(42n)).toBe(42);
  expect(encodeCell(2 ** 60)).toEqual({ kind: 'integer', value: '1152921504606846976' });
  expect(encodeCell(1.5)).toBe(1.5);
  expect(encodeCell(Infinity)).toEqual({ kind: 'text', value: 'Infinity', length: 8 });
  const bytes = new Uint8Array(40).map((_, index) => index);
  const blob = encodeCell(bytes);
  expect(blob).toEqual({
    kind: 'blob',
    bytes: 40,
    hex: [...bytes.slice(0, 32)].map((b) => b.toString(16).padStart(2, '0')).join(''),
  });
  expect(encodeCell(bytes.buffer)).toMatchObject({ kind: 'blob', bytes: 40 });
  expect(encodeCell(true)).toBe(1);
  expect(encodeCell(undefined)).toBeNull();
});

it('returns fewer rows when the reply would not fit one frame, and continues from nextOffset', async () => {
  const database = memoryDatabase('CREATE TABLE notes (body TEXT, extra TEXT)');
  const insert = database.prepare('INSERT INTO notes VALUES (?, ?)');
  for (let index = 0; index < 120; index += 1)
    insert.run('n' + index + '-' + 'y'.repeat(300), 'z'.repeat(300));
  const { connectionId } = sqliteConnection(database);
  const first = expectResult(await readRows(connectionId, 'notes', 0, 100));
  if (first.outcome !== 'rows') throw new Error('expected rows');
  expect(JSON.stringify(first).length).toBeLessThanOrEqual(MAX_PLUGIN_RESULT_CHARACTERS);
  expect(first.rows.length).toBeLessThan(100);
  expect(first.nextOffset).toBe(first.rows.length);
  const second = expectResult(await readRows(connectionId, 'notes', first.nextOffset ?? 0, 100));
  if (second.outcome !== 'rows') throw new Error('expected rows');
  expect(second.offset).toBe(first.rows.length);
  expect(second.rows[0]?.[0]).toMatchObject({
    value: expect.stringMatching(new RegExp('^n' + first.rows.length + '-')) as unknown,
  });
  const last = expectResult(await readRows(connectionId, 'notes', 115, 100));
  expect(last).toMatchObject({ nextOffset: null });
});

it('narrows one very wide row and refuses what cannot fit at all', () => {
  const wide = Array.from({ length: 200 }, (_, index) => 'c' + index);
  const result = fitRows(wide, [wide.map(() => 'v'.repeat(200))], 0, 1);
  expect(result).toMatchObject({ outcome: 'rows', nextOffset: null });
  if (result.outcome !== 'rows') throw new Error('expected rows');
  expect(result.rows[0]?.[0]).toEqual({ kind: 'text', value: 'v'.repeat(8), length: 200 });
  expect(JSON.stringify(result).length).toBeLessThanOrEqual(MAX_PLUGIN_RESULT_CHARACTERS);
  const tooMany = Array.from({ length: 512 }, (_, index) => 'column_' + 'q'.repeat(30) + index);
  expect(fitRows(tooMany, [], 0, 1)).toMatchObject({ outcome: 'refused' });
  const tooWide = Array.from({ length: 400 }, (_, index) => 'c' + index);
  expect(fitRows(tooWide, [tooWide.map(() => 'v')], 0, 1)).toMatchObject({ outcome: 'refused' });
});

it('reads writes and transaction boundaries from the statement text', () => {
  for (const sql of [
    'INSERT INTO t VALUES (1)',
    ' -- note\n update t set a = 1',
    'REPLACE INTO t VALUES (1)',
    'CREATE TABLE t (a)',
    'drop table t',
    'ALTER TABLE t ADD b',
    'SELECT 1; DELETE FROM t',
    'WITH x AS (SELECT 1) DELETE FROM t',
  ])
    expect(writesData(sql)).toBe(true);
  for (const sql of [
    'SELECT * FROM t',
    '/* INSERT */ SELECT 1',
    'PRAGMA table_info(t)',
    'WITH x AS (SELECT 1) SELECT * FROM x',
  ])
    expect(writesData(sql)).toBe(false);
  expect(transactionStep('BEGIN IMMEDIATE')).toBe('begin');
  expect(transactionStep('COMMIT;')).toBe('end');
  expect(transactionStep('end transaction')).toBe('end');
  expect(transactionStep('ROLLBACK')).toBe('end');
  expect(transactionStep('ROLLBACK TO sp1')).toBeNull();
  expect(transactionStep('SELECT 1')).toBeNull();
});

it('says when the schema of a large database did not fit one reply', async () => {
  const columns = Array.from({ length: 40 }, (_, index) => 'column_' + index + ' TEXT').join(', ');
  const tables = Array.from(
    { length: 30 },
    (_, index) => `CREATE TABLE table_${String(index).padStart(2, '0')} (${columns});`,
  ).join('\n');
  const small = sqliteConnection(memoryDatabase('CREATE TABLE todos (id INTEGER)'));
  const large = sqliteConnection(memoryDatabase(tables));
  const read = (connectionId: string) =>
    handleSqliteCommand({ operation: 'read-schema', connectionId });
  expect(expectResult(await read(small.connectionId))).toMatchObject({ truncated: false });
  const cut = expectResult(await read(large.connectionId));
  expect(cut).toMatchObject({ outcome: 'schema', truncated: true });
  expect(JSON.stringify(cut).length).toBeLessThanOrEqual(MAX_PLUGIN_RESULT_CHARACTERS);
  if (cut.outcome === 'schema') {
    expect(cut.tables.length).toBeGreaterThan(0);
    expect(cut.tables.length).toBeLessThan(30);
  }
});
