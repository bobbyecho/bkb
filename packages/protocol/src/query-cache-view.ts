import { cacheEventSchema } from './diagnostics/query-cache';
import type { CacheEventPayload } from './diagnostics/query-cache';
import { QUERY_CACHE_CHANNEL } from './plugin-channels';
import type { LogEvent, Target } from './models';

const MAX_TIMELINE = 500;
const MAX_VARIABLES_TEXT = 40;

export type QueryRowPayload = Extract<CacheEventPayload, { kind: 'row' }>['row'];

export interface QueryEntry {
  // Identifies the query across clients: the same key in two clients is two queries.
  id: string;
  // The event that carried the latest row; it is how the desktop names the row's source.
  eventId: string;
  row: QueryRowPayload;
}

export interface TimelineEntry {
  id: string;
  timestamp: number;
  event: Exclude<CacheEventPayload, { kind: 'row' }>;
}

export interface QueryCacheView {
  queries: QueryEntry[];
  timeline: TimelineEntry[];
  clientIds: string[];
}

function queryEntryId(clientId: string, queryId: string): string {
  return clientId + '\0' + queryId;
}

// The cache of one runtime as it is now, built from the `row` events (the latest row of each
// query, dropped when the query is removed), and everything that happened, oldest first.
export function queryCacheView(events: LogEvent[], target: Target): QueryCacheView {
  const queries = new Map<string, QueryEntry>();
  const timeline: TimelineEntry[] = [];
  const clientIds = new Set<string>();
  for (const event of events) {
    if (
      event.source !== 'sdk' ||
      event.channel !== QUERY_CACHE_CHANNEL ||
      event.workspaceId !== target.workspaceId ||
      event.targetId !== target.id ||
      event.runtimeInstanceId !== target.runtimeInstanceId
    )
      continue;
    const parsed = cacheEventSchema.safeParse(event.payload);
    if (!parsed.success) continue;
    const payload = parsed.data;
    clientIds.add(payload.clientId);
    if (payload.kind === 'row') {
      const id = queryEntryId(payload.clientId, payload.row.queryId);
      queries.set(id, { id, eventId: event.eventId, row: payload.row });
      continue;
    }
    if (payload.kind === 'query' && payload.phase === 'removed')
      queries.delete(queryEntryId(payload.clientId, payload.queryId));
    timeline.push({ id: event.eventId, timestamp: event.timestamp, event: payload });
  }
  return {
    queries: [...queries.values()].sort(
      (a, b) => a.row.key.localeCompare(b.row.key) || a.row.clientId.localeCompare(b.row.clientId),
    ),
    timeline: timeline.slice(-MAX_TIMELINE),
    clientIds: [...clientIds].sort(),
  };
}

function duration(durationMs: number | null): string {
  return durationMs === null ? '' : ' · ' + Math.round(durationMs) + ' ms';
}

function variablesText(event: Extract<TimelineEntry['event'], { kind: 'mutation' }>): string {
  const preview = event.variables;
  if (!preview || (preview.status !== 'available' && preview.status !== 'truncated')) return '';
  const text = preview.text;
  return (
    ' · ' + (text.length > MAX_VARIABLES_TEXT ? text.slice(0, MAX_VARIABLES_TEXT - 1) + '…' : text)
  );
}

// One timeline row in words: what kind of thing it is, what it is about, and what happened.
export function describeCacheEvent(event: TimelineEntry['event']): {
  kind: string;
  subject: string;
  text: string;
} {
  switch (event.kind) {
    case 'query': {
      const names = {
        'fetch-started': 'Fetch started',
        succeeded: 'Succeeded',
        failed: 'Failed',
        invalidated: 'Invalidated',
        removed: 'Removed',
      } as const;
      const error = event.phase === 'failed' && event.error ? ' · ' + event.error : '';
      return {
        kind: 'Query',
        subject: event.key,
        text: names[event.phase] + duration(event.durationMs) + error,
      };
    }
    case 'mutation': {
      const names = { started: 'Started', succeeded: 'Succeeded', failed: 'Failed' } as const;
      const error = event.phase === 'failed' && event.error ? ' · ' + event.error : '';
      const detail = event.phase === 'started' ? variablesText(event) : duration(event.durationMs);
      return { kind: 'Mutation', subject: event.name, text: names[event.phase] + detail + error };
    }
    case 'focus':
      return { kind: 'Window', subject: '', text: 'Window focused' };
    case 'online':
      return { kind: 'Network', subject: '', text: 'Back online' };
    case 'request':
      return {
        kind: 'BKB',
        subject: event.key,
        text: event.action === 'refetch' ? 'Refetch requested from BKB' : 'Invalidated from BKB',
      };
  }
}
