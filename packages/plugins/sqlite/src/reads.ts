import { MAX_PLUGIN_RESULT_CHARACTERS } from '../../../protocol/src/plugin-channels';
import { SQLITE_CELL_CHARACTERS } from '../../../protocol/src/sqlite-provider';
import type {
  SqliteCell,
  SqliteColumn,
  SqliteResult,
  SqliteTable,
} from '../../../protocol/src/sqlite-provider';
import { encodeCell } from './cells';
import { textOf } from './patch';
import {
  countRowsStatement,
  findTableStatement,
  indexListStatement,
  listTablesStatement,
  pageRowsStatement,
  tableInfoStatement,
} from './read-statements';
import type { ConnectionHandle, SqliteRows } from './types';

const MAX_TABLES = 512;
const MAX_COLUMNS = 512;
const NAME_CHARACTERS = 256;
// Shorter cell text to try when one row alone does not fit a reply.
const NARROW_CELL_CHARACTERS = [40, 8, 0];

type NamedRow = { [column: string]: unknown };

export function refused(reason: string): SqliteResult {
  return { outcome: 'refused', reason: reason.slice(0, 256) };
}

function records(result: SqliteRows): NamedRow[] {
  return result.rows.map((row) => {
    const record: NamedRow = {};
    result.columns.forEach((column, index) => (record[column] = row[index]));
    return record;
  });
}

function text(value: unknown, limit: number): string {
  return textOf(value).slice(0, limit);
}

function count(value: unknown): number | null {
  const number = typeof value === 'bigint' ? Number(value) : value;
  return typeof number === 'number' && Number.isSafeInteger(number) && number >= 0 ? number : null;
}

// `CREATE TABLE t (...) WITHOUT ROWID`: the clause follows the last parenthesis.
function isWithoutRowid(sql: unknown): boolean {
  return typeof sql === 'string' && /\bWITHOUT\s+ROWID\b/i.test(sql.slice(sql.lastIndexOf(')')));
}

function toColumn(row: NamedRow): SqliteColumn {
  return {
    name: text(row.name, NAME_CHARACTERS),
    type: text(row.type, 128),
    notNull: Number(row.notnull) === 1,
    primaryKey: count(row.pk) ?? 0,
    defaultValue:
      row.dflt_value === null || row.dflt_value === undefined ? null : text(row.dflt_value, 256),
  };
}

async function describeTable(connection: ConnectionHandle, row: NamedRow): Promise<SqliteTable> {
  const name = textOf(row.name);
  const type = row.type === 'view' ? 'view' : 'table';
  const columns = records(await connection.read(tableInfoStatement(name))).map(toColumn);
  const indexes =
    type === 'table'
      ? records(await connection.read(indexListStatement(name))).map((index) =>
          text(index.name, NAME_CHARACTERS),
        )
      : [];
  const counted = type === 'table' ? await connection.read(countRowsStatement(name)) : null;
  return {
    name: text(name, NAME_CHARACTERS),
    type,
    withoutRowid: isWithoutRowid(row.sql),
    columns: columns.slice(0, MAX_COLUMNS),
    indexes: indexes.slice(0, 128),
    rowCount: counted ? count(counted.rows[0]?.[0]) : null,
  };
}

// Tables and views with their columns, indexes and row counts, in name order. A reply that
// would not fit one frame keeps the tables that fit and says so.
export async function readSchema(connection: ConnectionHandle): Promise<SqliteResult> {
  const listed = records(await connection.read(listTablesStatement(MAX_TABLES)));
  const tables: SqliteTable[] = [];
  let size = JSON.stringify({ outcome: 'schema', tables: [], truncated: false }).length;
  for (const row of listed) {
    const table = await describeTable(connection, row);
    size += JSON.stringify(table).length + (tables.length ? 1 : 0);
    if (size > MAX_PLUGIN_RESULT_CHARACTERS) break;
    tables.push(table);
  }
  const truncated = tables.length < listed.length || listed.length >= MAX_TABLES;
  return { outcome: 'schema', tables, truncated };
}

function encodeRow(row: unknown[], width: number, limit: number): SqliteCell[] {
  const cells: SqliteCell[] = [];
  for (let index = 0; index < width; index += 1) {
    const cell = encodeCell(row[index], limit);
    cells.push(
      limit === 0 && cell && typeof cell === 'object' && cell.kind === 'blob'
        ? { ...cell, hex: '' }
        : cell,
    );
  }
  return cells;
}

// One row as it will be sent, narrowed when it alone would not fit.
function fittedRow(row: unknown[], width: number, room: number): SqliteCell[] | null {
  for (const limit of [SQLITE_CELL_CHARACTERS, ...NARROW_CELL_CHARACTERS]) {
    const cells = encodeRow(row, width, limit);
    if (JSON.stringify(cells).length <= room) return cells;
  }
  return null;
}

// The rows that fit one reply. `rows` holds one more than asked for when more rows follow.
export function fitRows(
  columns: string[],
  rows: unknown[][],
  offset: number,
  limit: number,
): SqliteResult {
  const names = columns.slice(0, MAX_COLUMNS).map((name) => text(name, NAME_CHARACTERS));
  const empty = { outcome: 'rows', columns: names, rows: [], offset };
  let size = JSON.stringify({ ...empty, nextOffset: Number.MAX_SAFE_INTEGER }).length;
  if (size > MAX_PLUGIN_RESULT_CHARACTERS)
    return refused('The table has too many columns to send.');
  const kept: SqliteCell[][] = [];
  for (const row of rows.slice(0, limit)) {
    const separator = kept.length ? 1 : 0;
    const room = MAX_PLUGIN_RESULT_CHARACTERS - size - separator;
    const cells = kept.length
      ? encodeRow(row, names.length, SQLITE_CELL_CHARACTERS)
      : fittedRow(row, names.length, room);
    const length = cells ? JSON.stringify(cells).length : Infinity;
    if (!cells || length > room) break;
    kept.push(cells);
    size += length + separator;
  }
  if (!kept.length && rows.length) return refused('One row of this table is too large to send.');
  const more = kept.length < rows.length;
  return {
    outcome: 'rows',
    columns: names,
    rows: kept,
    offset,
    nextOffset: more ? offset + kept.length : null,
  };
}

function primaryKey(columns: NamedRow[]): string[] {
  return columns
    .filter((column) => (count(column.pk) ?? 0) > 0)
    .sort((left, right) => (count(left.pk) ?? 0) - (count(right.pk) ?? 0))
    .map((column) => textOf(column.name));
}

// A page of rows of one table or view, in a stable order. The name must match a table or view
// in sqlite_master exactly; the statement is built from it, never from text BKB received.
export async function readRows(
  connection: ConnectionHandle,
  table: string,
  offset: number,
  limit: number,
): Promise<SqliteResult> {
  const found = records(await connection.read(findTableStatement(table)))[0];
  if (!found) return refused('There is no table or view named ' + JSON.stringify(table) + '.');
  const info = records(await connection.read(tableInfoStatement(table)));
  const order =
    found.type === 'view' ? null : isWithoutRowid(found.sql) ? primaryKey(info) : 'rowid';
  const page = await connection.read(pageRowsStatement(table, order, limit + 1, offset));
  const columns = page.columns.length ? page.columns : info.map((column) => textOf(column.name));
  return fitRows(columns, page.rows, offset, limit);
}
