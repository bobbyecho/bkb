import { describeCacheEvent } from '@bkb/protocol';
import type { QueryCacheView, QueryEntry, TimelineEntry } from '@bkb/protocol';

export interface QueryFilter {
  query: string;
  status: string;
  // A client id, or `all`. Only offered when the app has more than one query client.
  client: string;
}

export const NO_FILTER: QueryFilter = { query: '', status: 'all', client: 'all' };

export function matchesQuery(entry: QueryEntry, filter: QueryFilter): boolean {
  return (
    (filter.status === 'all' || entry.row.status === filter.status) &&
    (filter.client === 'all' || entry.row.clientId === filter.client) &&
    entry.row.key.toLowerCase().includes(filter.query.trim().toLowerCase())
  );
}

export function matchesTimeline(entry: TimelineEntry, filter: QueryFilter): boolean {
  if (filter.client !== 'all' && entry.event.clientId !== filter.client) return false;
  const text = describeCacheEvent(entry.event);
  return (text.subject + ' ' + text.text + ' ' + text.kind)
    .toLowerCase()
    .includes(filter.query.trim().toLowerCase());
}

export function applyFilters(
  model: QueryCacheView | undefined,
  filter: QueryFilter,
): { queries: QueryEntry[]; timeline: TimelineEntry[] } {
  return {
    queries: (model?.queries ?? []).filter((entry) => matchesQuery(entry, filter)),
    timeline: (model?.timeline ?? []).filter((entry) => matchesTimeline(entry, filter)),
  };
}

// The subject of a timeline row, led by the client when the app has several, so two clients
// asking for the same key can be told apart.
export function subjectWithClient(subject: string, clientId: string, showClient: boolean): string {
  if (!showClient) return subject;
  return subject ? clientId + ' · ' + subject : clientId;
}
