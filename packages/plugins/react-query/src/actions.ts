import { snapshotValue } from '@bkb/core/plugin';
import { formatQueryKey } from './key';
import { isFetching, isRefetchable } from './snapshot';
import type { JsonValue } from '../../../protocol/src/wire';
import type { QueryClientLike, QueryLike } from './types';
import type {
  CacheEvent,
  QueryAction,
  QueryActionResult,
} from '../../../protocol/src/query-cache-provider';

export type QueryDataReply =
  { outcome: 'data'; data: JsonValue; truncated: boolean } | { outcome: 'refused'; reason: string };

function refused(reason: string): { outcome: 'refused'; reason: string } {
  return { outcome: 'refused', reason };
}

// Why a refetch must not run now, or undefined when it may. The rules come from measuring
// React Query 3, 4 and 5: a query without a queryFn ends in the error state when refetched,
// a disabled one is ignored by 4 and 5 but refetched by 3, and a second refetch cancels the
// fetch in flight unless told otherwise.
function refetchBlocker(client: QueryClientLike, query: QueryLike): string | undefined {
  if (isFetching(query)) return 'The query is already fetching.';
  if (!isRefetchable(client, query))
    return 'The query has no query function, or every component using it has it disabled.';
  return undefined;
}

function find(client: QueryClientLike, queryId: string): QueryLike | undefined {
  return client
    .getQueryCache()
    .getAll()
    .find((query) => query.queryHash === queryId);
}

// Refetches or invalidates exactly one query, the one with this id. The request is reported on
// the timeline first so the fetch that follows has a visible cause. React Query starts the
// fetch synchronously, so whether one began is read straight afterwards; the promise itself is
// not awaited, because a slow request must not hold the reply to the desktop.
export function runQueryAction(
  client: QueryClientLike,
  clientId: string,
  action: QueryAction,
  queryId: string,
  emit: (event: CacheEvent) => void,
  now: () => number = Date.now,
): QueryActionResult {
  const query = find(client, queryId);
  if (!query) return refused('The query no longer exists.');
  if (action === 'refetch') {
    const blocker = refetchBlocker(client, query);
    if (blocker) return refused(blocker);
  }
  emit({
    kind: 'request',
    clientId,
    action,
    queryId,
    key: formatQueryKey(query.queryKey),
    timestamp: now(),
  });
  const filters = { queryKey: query.queryKey, exact: true };
  const pending =
    action === 'refetch'
      ? client.refetchQueries(filters, { cancelRefetch: false })
      : client.invalidateQueries(filters);
  pending.catch(() => undefined);
  return { outcome: 'done', fetchStarted: isFetching(query) };
}

// The data a query holds, for the desktop to browse. Nothing is read from the network and the
// query is not touched; credential-like fields are redacted and a large value is cut.
export function readQueryData(client: QueryClientLike, queryId: string): QueryDataReply {
  const query = find(client, queryId);
  if (!query) return refused('The query no longer exists.');
  if (query.state.dataUpdatedAt === 0 && (query.state as { data?: unknown }).data === undefined)
    return refused('The query has no data yet.');
  const { data, truncated } = snapshotValue((query.state as { data?: unknown }).data);
  return { outcome: 'data', data, truncated };
}
