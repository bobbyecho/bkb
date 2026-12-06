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

// Rows a statement returned, else the rows it changed.
export function rowsText(statement: StatementRecord): string {
  if (statement.rows !== null) return String(statement.rows);
  if (statement.changes !== null) return String(statement.changes);
  return '-';
}

export function connectionName(entry: StatementEntry): string {
  return entry.connection?.name ?? entry.statement.connectionId;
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
