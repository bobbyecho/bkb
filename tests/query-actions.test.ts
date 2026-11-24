import { expect, it } from 'vitest';
import {
  actionNote,
  refetchBlocker,
  STATUS_LABEL,
} from '../apps/desktop/src/renderer/query-actions';
import type { QueryRowPayload } from '../packages/protocol/src/query-cache-view';

const row = (patch: Partial<QueryRowPayload> = {}): QueryRowPayload => ({
  clientId: 'queryClient',
  queryId: 'q',
  key: "['a']",
  status: 'fresh',
  observers: 1,
  fetchCount: 1,
  updatedAt: 1,
  refetchable: true,
  source: null,
  ...patch,
});

it('lets Refetch run for a query that can be refetched in a connected app', () => {
  expect(refetchBlocker(row(), true)).toBeUndefined();
});

it('says why Refetch is unavailable, most basic reason first', () => {
  expect(refetchBlocker(row(), false)).toBe('The app is disconnected.');
  expect(refetchBlocker(row({ status: 'fetching' }), true)).toBe('The query is already fetching.');
  expect(refetchBlocker(row({ refetchable: false }), true)).toMatch(/no query function/);
  expect(refetchBlocker(row({ refetchable: false, status: 'fetching' }), true)).toBe(
    'The query is already fetching.',
  );
});

it('words what happened after an action in the app’s own terms', () => {
  expect(actionNote('refetch', { outcome: 'done', fetchStarted: true })).toBe('Refetch started.');
  expect(actionNote('invalidate', { outcome: 'done', fetchStarted: true })).toBe(
    'Invalidated. The query is refetching.',
  );
  expect(actionNote('invalidate', { outcome: 'done', fetchStarted: false })).toBe(
    'Marked stale. It refetches when something uses it.',
  );
  expect(actionNote('refetch', { outcome: 'refused', reason: 'The query no longer exists.' })).toBe(
    'The query no longer exists.',
  );
  expect(actionNote('refetch', { outcome: 'data', data: null, truncated: false })).toBe('');
});

it('has a word for every status the app can report', () => {
  const statuses: Array<QueryRowPayload['status']> = [
    'fetching',
    'paused',
    'error',
    'inactive',
    'idle',
    'stale',
    'fresh',
  ];
  for (const status of statuses) expect(STATUS_LABEL[status]).toMatch(/^[A-Z][a-z]+$/);
});
