import { formatQueryKey } from './key';
import type { QueryClientLike, QueryLike } from './types';
import type { QueryRow, QueryStatus } from '../../../protocol/src/query-cache-provider';

export function isFetching(query: QueryLike): boolean {
  const state = query.state;
  return state.fetchStatus === undefined
    ? state.isFetching === true
    : state.fetchStatus === 'fetching';
}

function isPaused(query: QueryLike): boolean {
  return query.state.fetchStatus === 'paused';
}

// `enabled` can be a function in newer versions; it cannot be evaluated here without running
// application code, so only an explicit `false` counts as disabled.
function hasActiveObserver(query: QueryLike): boolean {
  if (typeof query.isActive === 'function') return query.isActive();
  const observers = query.observers ?? [];
  return observers.some((observer) => observer.options?.enabled !== false);
}

function hasQueryFunction(client: QueryClientLike, query: QueryLike): boolean {
  if (typeof query.options?.queryFn === 'function') return true;
  const defaults = client.getDefaultOptions ? client.getDefaultOptions() : undefined;
  return typeof defaults?.queries?.queryFn === 'function';
}

// Whether a refetch is safe and meaningful. Without a query function a refetch leaves the query
// in the error state; when every observer is disabled React Query 4 and 5 ignore it while 3
// would run it, so BKB refuses in all versions.
export function isRefetchable(client: QueryClientLike, query: QueryLike): boolean {
  if (!hasQueryFunction(client, query)) return false;
  const observers = query.observers ?? [];
  return observers.length === 0 || hasActiveObserver(query);
}

export function queryStatus(query: QueryLike): QueryStatus {
  if (isFetching(query)) return 'fetching';
  if (isPaused(query)) return 'paused';
  if (query.state.status === 'error') return 'error';
  if (!(query.observers ?? []).length) return 'inactive';
  if (query.state.dataUpdatedAt === 0) return 'idle';
  return typeof query.isStale === 'function' && !query.isStale() ? 'fresh' : 'stale';
}

export function queryRow(
  client: QueryClientLike,
  clientId: string,
  query: QueryLike,
  fetchCount: number,
  source: QueryRow['source'],
): QueryRow {
  return {
    clientId,
    queryId: query.queryHash,
    key: formatQueryKey(query.queryKey),
    status: queryStatus(query),
    observers: (query.observers ?? []).length,
    fetchCount,
    updatedAt: query.state.dataUpdatedAt > 0 ? query.state.dataUpdatedAt : null,
    refetchable: isRefetchable(client, query),
    source,
  };
}
