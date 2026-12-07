import type { SqliteCell } from '@bkb/protocol';
import type { KeyValueEntry } from './ui/KeyValueList';
import type { StatementEntry, StatementRecord } from './sqlite-model';

// How SQLite values and statements read in the tool: one line per row, full values in the detail.

// The statement's leading keyword (SELECT, INSERT, PRAGMA…), or the method when the text has none.
export function operationOf(statement: StatementRecord): string {
  const keyword = /^\s*(?:--[^\n]*\n\s*)*([A-Za-z]+)/.exec(statement.sql)?.[1];
  return keyword ? keyword.toUpperCase() : statement.method;
}

export function oneLine(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim();
}

export function durationText(durationMs: number | null): string {
  if (durationMs === null) return '-';
  return (durationMs < 10 ? durationMs.toFixed(1) : Math.round(durationMs).toString()) + ' ms';
}

// Rows a read returned, or rows a write changed; '-' when the library did not say. A read's
// "changes" is what SQLite left from the last write, so it is never shown for a read.
export function rowsText(statement: StatementRecord): string {
  const count = statement.write ? statement.changes : statement.rows;
  return count === null ? '-' : String(count);
}

// The database a statement ran on, by file name (the connection reports its full path).
export function connectionName(entry: StatementEntry): string {
  const name = entry.connection?.name;
  return name ? (name.split(/[\\/]/).at(-1) ?? name) : entry.statement.connectionId;
}

export function matchesStatement(entry: StatementEntry, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [
    entry.statement.sql,
    connectionName(entry),
    operationOf(entry.statement),
    entry.statement.error ?? '',
  ]
    .join('\n')
    .toLowerCase()
    .includes(needle);
}

// A cell on one line of the rows table.
export function cellText(cell: SqliteCell): string {
  if (cell === null) return 'NULL';
  if (typeof cell === 'number') return String(cell);
  if (cell.kind === 'integer') return cell.value;
  if (cell.kind === 'blob') return `BLOB, ${cell.bytes} bytes`;
  return cell.length > cell.value.length ? cell.value + '…' : cell.value;
}

// Values longer than this (JSON, long strings) are cut in the rows table; everything else is
// shown whole, so a column is as wide as its values.
const LONG_CELL_CHARACTERS = 60;

export function isLongCell(cell: SqliteCell): boolean {
  return cellText(cell).length > LONG_CELL_CHARACTERS;
}

// The row search: free words match any column, `column:value` matches that column only (the
// column name without regard to case). Every term must match.
export function matchesRow(columns: string[], cells: SqliteCell[], query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const texts = cells.map((cell) => cellText(cell).toLowerCase());
  const named = new Map(columns.map((column, index) => [column.toLowerCase(), index]));
  return terms.every((term) => {
    const colon = term.indexOf(':');
    const index = colon > 0 ? named.get(term.slice(0, colon)) : undefined;
    if (index !== undefined) return (texts[index] ?? '').includes(term.slice(colon + 1));
    return texts.some((text) => text.includes(term));
  });
}

// A cell in the row detail, saying what was cut and how long it really is.
export function cellDetail(cell: SqliteCell): string {
  if (cell === null || typeof cell === 'number' || cell.kind === 'integer') return cellText(cell);
  if (cell.kind === 'blob')
    return `BLOB, ${cell.bytes} bytes${cell.hex ? ': ' + cell.hex + (cell.bytes * 2 > cell.hex.length ? '…' : '') : ''}`;
  if (cell.length > cell.value.length)
    return `${cell.value}… (first ${cell.value.length} of ${cell.length} characters)`;
  return cell.value;
}

export function rowEntries(columns: string[], row: SqliteCell[]): KeyValueEntry[] {
  return columns.map((column, index) => ({ key: column, value: cellDetail(row[index] ?? null) }));
}

export function paramsText(params: StatementRecord['params']): string {
  if (params === null) return 'None';
  if (params.status === 'available') return params.text;
  if (params.status === 'truncated') return params.text + '…';
  return params.reason;
}
