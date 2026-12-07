import { expect, it } from 'vitest';
import {
  cellDetail,
  cellText,
  durationText,
  isLongCell,
  matchesRow,
  matchesStatement,
  oneLine,
  operationOf,
  paramsText,
  rowEntries,
  rowsText,
} from '../apps/desktop/src/renderer/sqlite-rows';
import type { StatementEntry, StatementRecord } from '../apps/desktop/src/renderer/sqlite-model';
import { readRows } from '../apps/desktop/src/renderer/sqlite-pages';

const record = (patch: Partial<StatementRecord> = {}): StatementRecord => ({
  connectionId: 'c1',
  statementId: 's1',
  sql: '  -- load\n  select *\n  from todos\n',
  sqlTruncated: false,
  params: null,
  method: 'getAllAsync',
  startedAt: 1,
  durationMs: 12.6,
  rows: 3,
  changes: null,
  lastInsertRowId: null,
  error: null,
  transactionId: null,
  write: false,
  ...patch,
});

it('reads a statement row on one line', () => {
  expect(operationOf(record())).toBe('SELECT');
  expect(operationOf(record({ sql: '' }))).toBe('getAllAsync');
  expect(oneLine(record().sql)).toBe('-- load select * from todos');
  expect(durationText(0.42)).toBe('0.4 ms');
  expect(durationText(12.6)).toBe('13 ms');
  expect(durationText(null)).toBe('-');
  expect(rowsText(record())).toBe('3');
  expect(rowsText(record({ rows: null, changes: 2, write: true }))).toBe('2');
  // A read's "changes" is left over from the last write and is not shown.
  expect(rowsText(record({ rows: null, changes: 0, write: false }))).toBe('-');
  expect(rowsText(record({ rows: null }))).toBe('-');
});

it('searches statement text, connection, operation and error', () => {
  const entry: StatementEntry = {
    id: 'e1',
    statement: record({ error: 'no such table: todos' }),
    connection: { connectionId: 'c1', library: 'expo-sqlite', name: 'app.db' },
  };
  expect(matchesStatement(entry, 'APP.DB')).toBe(true);
  expect(matchesStatement(entry, 'no such table')).toBe(true);
  expect(matchesStatement(entry, 'select')).toBe(true);
  expect(matchesStatement(entry, 'insert')).toBe(false);
  expect(matchesStatement(entry, '  ')).toBe(true);
});

it('shows cells bounded in the table and with their real size in the detail', () => {
  const cut = { kind: 'text' as const, value: 'abc', length: 900 };
  expect(cellText(null)).toBe('NULL');
  expect(cellText(2.5)).toBe('2.5');
  expect(cellText(cut)).toBe('abc…');
  expect(cellDetail(cut)).toBe('abc… (first 3 of 900 characters)');
  expect(cellText({ kind: 'integer', value: '9007199254740993' })).toBe('9007199254740993');
  expect(cellText({ kind: 'blob', bytes: 40, hex: '00ff' })).toBe('BLOB, 40 bytes');
  expect(cellDetail({ kind: 'blob', bytes: 40, hex: '00ff' })).toBe('BLOB, 40 bytes: 00ff…');
  expect(cellDetail({ kind: 'blob', bytes: 2, hex: '00ff' })).toBe('BLOB, 2 bytes: 00ff');
  expect(rowEntries(['id', 'title'], [1, { kind: 'text', value: 'Buy milk', length: 8 }])).toEqual([
    { key: 'id', value: '1' },
    { key: 'title', value: 'Buy milk' },
  ]);
});

it('shows parameters as the app previewed them', () => {
  expect(paramsText(null)).toBe('None');
  expect(
    paramsText({ status: 'available', format: 'javascript-preview', text: "['Buy milk']" }),
  ).toBe("['Buy milk']");
  expect(paramsText({ status: 'truncated', format: 'javascript-preview', text: "['a'" })).toBe(
    "['a'…",
  );
  expect(paramsText({ status: 'omitted', reason: 'Too large.' })).toBe('Too large.');
});

it('reads every page by itself, small pages of a wide table included, up to the cap', async () => {
  const offsets: number[] = [];
  // A wide table: only 9 rows fit one reply, 12 rows in all.
  const reader = {
    schema: () => Promise.reject(new Error('unused')),
    rows: (_table: string, offset: number) => {
      offsets.push(offset);
      const rows = Array.from({ length: Math.min(9, 12 - offset) }, (_, index) => [offset + index]);
      const next = offset + rows.length;
      return Promise.resolve({
        outcome: 'rows' as const,
        columns: ['id'],
        rows,
        offset,
        nextOffset: next < 12 ? next : null,
      });
    },
  };
  const pages: number[] = [];
  const all = await readRows(
    reader,
    'deliveries',
    1000,
    (read) => pages.push(read.rows.length),
    () => false,
  );
  expect(offsets).toEqual([0, 9]);
  expect(pages).toEqual([9]);
  expect(all).toMatchObject({ more: false });
  expect(all.rows).toHaveLength(12);
  offsets.length = 0;
  const capped = await readRows(
    reader,
    'deliveries',
    10,
    () => undefined,
    () => false,
  );
  expect(capped.rows).toHaveLength(10);
  expect(capped.more).toBe(true);
});

it('finds rows by free words in any column and by column:value in one column', () => {
  const columns = ['awb_id', 'awb_status_name', 'note'];
  const row = [2042028332, { kind: 'text' as const, value: 'ANT', length: 3 }, null];
  expect(matchesRow(columns, row, '')).toBe(true);
  expect(matchesRow(columns, row, 'ant')).toBe(true);
  expect(matchesRow(columns, row, 'AWB_STATUS_NAME:ant 2042')).toBe(true);
  expect(matchesRow(columns, row, 'awb_id:ant')).toBe(false);
  expect(matchesRow(columns, row, 'note:null')).toBe(true);
  expect(matchesRow(columns, row, 'missing')).toBe(false);
  expect(isLongCell({ kind: 'text', value: 'x'.repeat(61), length: 61 })).toBe(true);
  expect(isLongCell({ kind: 'text', value: 'Paket Double', length: 12 })).toBe(false);
});
