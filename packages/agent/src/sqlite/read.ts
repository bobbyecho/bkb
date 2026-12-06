import { DatabaseSync } from 'node:sqlite';
import type { SQLOutputValue, StatementSync } from 'node:sqlite';
import { SQLITE_BLOB_PREVIEW_BYTES, SQLITE_CELL_CHARACTERS } from '@bkb/protocol';
import type { SqliteCell, SqliteColumn, SqliteResult, SqliteTable } from '@bkb/protocol';

// Reads a copied database file with node:sqlite into the same shapes the app's adapters send
// (packages/protocol/src/sqlite-provider.ts). Every statement is built here; nothing the desktop
// sends is run as SQL. The copy is opened read-only.

const MAX_TABLES = 512;
const MAX_COLUMNS = 512;
const MAX_INDEXES = 128;
const NAME_CHARACTERS = 256;

type Row = Record<string, SQLOutputValue>;

export function openCopy(path: string): DatabaseSync {
  return new DatabaseSync(path, { readOnly: true });
}

export function quoteIdentifier(name: string): string {
  return '"' + name.replaceAll('"', '""') + '"';
}

function cut(value: string, characters: number): string {
  return value.length > characters ? value.slice(0, characters) : value;
}

function integerCell(value: bigint): SqliteCell {
  const safe =
    value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(-Number.MAX_SAFE_INTEGER);
  return safe ? Number(value) : { kind: 'integer', value: value.toString() };
}

// One stored value as BKB shows it: long text cut with its full length kept, a BLOB as its size
// and leading bytes in hex, an integer beyond 2^53 as its decimal text.
export function toCell(value: SQLOutputValue): SqliteCell {
  if (value === null) return null;
  if (typeof value === 'bigint') return integerCell(value);
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return value;
    return { kind: 'text', value: String(value), length: String(value).length };
  }
  if (typeof value === 'string')
    return { kind: 'text', value: cut(value, SQLITE_CELL_CHARACTERS), length: value.length };
  const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  return {
    kind: 'blob',
    bytes: bytes.byteLength,
    hex: bytes.subarray(0, SQLITE_BLOB_PREVIEW_BYTES).toString('hex'),
  };
}

function text(value: SQLOutputValue, characters: number): string {
  return cut(typeof value === 'string' ? value : String(value ?? ''), characters);
}

function columnsOf(db: DatabaseSync, table: string): SqliteColumn[] {
  const rows = db.prepare('SELECT * FROM pragma_table_info(?) ORDER BY cid').all(table) as Row[];
  return rows.slice(0, MAX_COLUMNS).map((row) => ({
    name: text(row.name ?? null, NAME_CHARACTERS),
    type: text(row.type ?? null, 128),
    notNull: Number(row.notnull) === 1,
    primaryKey: Number(row.pk) || 0,
    defaultValue: row.dflt_value === null ? null : text(row.dflt_value ?? null, NAME_CHARACTERS),
  }));
}

function indexesOf(db: DatabaseSync, table: string): string[] {
  const rows = db.prepare('SELECT name FROM pragma_index_list(?)').all(table) as Row[];
  return rows.slice(0, MAX_INDEXES).map((row) => text(row.name ?? null, NAME_CHARACTERS));
}

function rowCountOf(db: DatabaseSync, table: string): number | null {
  try {
    const row = db.prepare(`SELECT count(*) AS n FROM ${quoteIdentifier(table)}`).get() as Row;
    return Number(row.n);
  } catch {
    return null;
  }
}

interface ListedTable {
  name: string;
  type: 'table' | 'view';
  withoutRowid: boolean;
}

// User tables and views of the main schema; SQLite's own and shadow tables are left out.
function listTables(db: DatabaseSync): ListedTable[] {
  const rows = db
    .prepare(
      "SELECT name, type, wr FROM pragma_table_list WHERE schema = 'main' AND type IN ('table', 'view', 'virtual') ORDER BY name",
    )
    .all() as Row[];
  return rows
    .map((row) => ({
      name: String(row.name),
      type: row.type === 'view' ? ('view' as const) : ('table' as const),
      withoutRowid: Number(row.wr) === 1,
    }))
    .filter((table) => !table.name.startsWith('sqlite_') && table.name.length <= NAME_CHARACTERS)
    .slice(0, MAX_TABLES);
}

export function readSchema(db: DatabaseSync): SqliteTable[] {
  return listTables(db).map((table) => ({
    ...table,
    columns: columnsOf(db, table.name),
    indexes: indexesOf(db, table.name),
    rowCount: table.type === 'table' ? rowCountOf(db, table.name) : null,
  }));
}

// Pages follow the rowid, or the primary key of a WITHOUT ROWID table, so they stay stable
// while the app appends. A view keeps the order SQLite gives it.
function orderClause(table: ListedTable, columns: SqliteColumn[]): string {
  if (table.type === 'view') return '';
  if (!table.withoutRowid) return ' ORDER BY rowid';
  const keys = columns
    .filter((column) => column.primaryKey > 0)
    .sort((left, right) => left.primaryKey - right.primaryKey);
  return keys.length ? ' ORDER BY ' + keys.map((key) => quoteIdentifier(key.name)).join(', ') : '';
}

function pageStatement(db: DatabaseSync, table: ListedTable): StatementSync {
  const order = orderClause(table, columnsOf(db, table.name));
  const statement = db.prepare(
    `SELECT * FROM ${quoteIdentifier(table.name)}${order} LIMIT ? OFFSET ?`,
  );
  statement.setReadBigInts(true);
  return statement;
}

export function readRows(
  db: DatabaseSync,
  tableName: string,
  offset: number,
  limit: number,
): SqliteResult {
  const table = listTables(db).find((candidate) => candidate.name === tableName);
  if (!table) return { outcome: 'refused', reason: 'That table is not in this database.' };
  const statement = pageStatement(db, table);
  const columns = statement
    .columns()
    .slice(0, MAX_COLUMNS)
    .map((column) => cut(column.name, NAME_CHARACTERS));
  statement.setReturnArrays(true);
  const fetched = statement.all(limit + 1, offset) as unknown as SQLOutputValue[][];
  const rows = fetched.slice(0, limit).map((row) => row.slice(0, MAX_COLUMNS).map(toCell));
  return {
    outcome: 'rows',
    columns,
    rows,
    offset,
    nextOffset: fetched.length > limit ? offset + limit : null,
  };
}
