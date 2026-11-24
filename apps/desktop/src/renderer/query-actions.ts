import type { QueryResult, QueryRowPayload } from '@bkb/protocol';

export const STATUS_LABEL: Record<QueryRowPayload['status'], string> = {
  fetching: 'Fetching',
  paused: 'Paused',
  error: 'Error',
  inactive: 'Inactive',
  idle: 'Idle',
  stale: 'Stale',
  fresh: 'Fresh',
};

// Why Refetch is unavailable for a query right now, or undefined when it may run. The app checks
// again before it acts; this only keeps the button honest.
export function refetchBlocker(row: QueryRowPayload, connected: boolean): string | undefined {
  if (!connected) return 'The app is disconnected.';
  if (row.status === 'fetching') return 'The query is already fetching.';
  if (!row.refetchable)
    return 'The query has no query function, or every component using it has it disabled.';
  return undefined;
}

// The sentence under the buttons after an action, in the app's own words.
export function actionNote(action: 'refetch' | 'invalidate', result: QueryResult): string {
  if (result.outcome === 'refused') return result.reason;
  if (result.outcome === 'data') return '';
  if (action === 'refetch') return 'Refetch started.';
  return result.fetchStarted
    ? 'Invalidated. The query is refetching.'
    : 'Marked stale. It refetches when something uses it.';
}
