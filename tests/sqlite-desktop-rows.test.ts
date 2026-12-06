import { expect, it } from 'vitest';
import {
  cellDetail,
  cellText,
  durationText,
  matchesStatement,
  oneLine,
  operationOf,
  paramsText,
  rowEntries,
  rowsText,
} from '../apps/desktop/src/renderer/sqlite-rows';
import type { StatementEntry, StatementRecord } from '../apps/desktop/src/renderer/sqlite-model';
import { reread } from '../apps/desktop/src/renderer/sqlite-pages';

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
  expect(rowsText(record({ rows: null, changes: 2 }))).toBe('2');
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

it('reads again every page already shown, so a refresh keeps the rows the reader scrolled to', async () => {
  const offsets: number[] = [];
  const reader = {
    schema: () => Promise.reject(new Error('unused')),
    rows: (_table: string, offset: number) => {
      offsets.push(offset);
      const rows = Array.from({ length: offset < 200 ? 100 : 20 }, (_, index) => [offset + index]);
      return Promise.resolve({
        outcome: 'rows' as const,
        columns: ['id'],
        rows,
        offset,
        nextOffset: offset < 200 ? offset + 100 : null,
      });
    },
  };
  const state = await reread(reader, 'todos', 150);
  expect(offsets).toEqual([0, 100]);
  expect(state).toMatchObject({ status: 'ready', nextOffset: 200 });
  if (state.status === 'ready') expect(state.rows).toHaveLength(200);
  offsets.length = 0;
  await reread(reader, 'todos', 0);
  expect(offsets).toEqual([0]);
});
