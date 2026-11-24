import { expect, it } from 'vitest';
import {
  formatUpdateTime,
  matchesUpdate,
  storeUpdateRows,
} from '../apps/desktop/src/renderer/store-update-rows';
import type { StoreUpdatePayload } from '../packages/protocol/src/diagnostics/state-stores';

const preview = (text: string) => ({
  status: 'available' as const,
  format: 'javascript-preview' as const,
  text,
});

const update: StoreUpdatePayload = {
  storeId: 'cart',
  store: 'cart',
  action: 'addItem',
  duringAsyncAction: false,
  changes: [
    { path: 'count', kind: 'changed', before: preview('0'), after: preview('1') },
    { path: 'items[0]', kind: 'added', before: null, after: preview('"milk"') },
    { path: 'old', kind: 'removed', before: preview('1'), after: null },
    { path: '', kind: 'changed', before: preview('1'), after: preview('2') },
  ],
  omittedChanges: 0,
  timestamp: 1,
  source: null,
};

it('turns changed paths into diff rows that say, in words, what happened to each', () => {
  const rows = storeUpdateRows(update);
  expect(rows.map((row) => [row.path, row.note])).toEqual([
    ['count', 'Changed'],
    ['items[0]', 'Added'],
    ['old', 'Removed'],
    ['state', 'Changed'],
  ]);
  expect(rows[1]?.before).toBeNull();
  expect(rows[2]?.after).toBeNull();
  expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
});

it('writes the time of day with milliseconds', () => {
  expect(formatUpdateTime(new Date(2026, 0, 2, 13, 4, 5, 6).getTime())).toBe('13:04:05.006');
  expect(formatUpdateTime(new Date(2026, 0, 2, 0, 0, 0, 0).getTime())).toBe('00:00:00.000');
});

it('matches the search text against the store, the action and every path', () => {
  expect(matchesUpdate(update, '')).toBe(true);
  expect(matchesUpdate(update, '  ')).toBe(true);
  expect(matchesUpdate(update, 'CART')).toBe(true);
  expect(matchesUpdate(update, 'additem')).toBe(true);
  expect(matchesUpdate(update, 'items[0]')).toBe(true);
  expect(matchesUpdate(update, 'session')).toBe(false);
});
