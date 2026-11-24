import { describeError } from './errors';
import { formatQueryKey } from './key';
import { isFetching, queryRow } from './snapshot';
import type { QueryCacheLike, QueryClientLike, QueryLike } from './types';
import type { CacheEvent, QueryRow } from '../../../protocol/src/query-cache-provider';

// What was seen of a query at its previous notification. Transitions are read from the
// differences, not from the library's event types, because React Query 3 reports no action.
interface Seen {
  key: string;
  fetching: boolean;
  invalidated: boolean;
  dataUpdatedAt: number;
  errorUpdatedAt: number;
  startedAt: number | null;
  fetchCount: number;
  // The last row sent for the query, to send another only when something in it changed.
  rowSignature: string;
}

function isQuery(value: unknown): value is QueryLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { queryHash?: unknown }).queryHash === 'string'
  );
}

// React Query 4 and 5 notify `{ type, query }`; 3 notifies the query itself.
function queryOf(event: unknown): QueryLike | undefined {
  if (isQuery(event)) return event;
  const inner = (event as { query?: unknown } | null)?.query;
  return isQuery(inner) ? inner : undefined;
}

export class QueryWatcher {
  private readonly seen = new Map<string, Seen>();
  private stopSubscription: (() => void) | undefined;

  constructor(
    private readonly client: QueryClientLike,
    private readonly clientId: string,
    private readonly emit: (event: CacheEvent) => void,
    private readonly now: () => number = Date.now,
    private readonly source: QueryRow['source'] = null,
  ) {}

  // Records the queries that already exist without reporting them, then follows the cache.
  start(): void {
    const cache: QueryCacheLike = this.client.getQueryCache();
    for (const query of cache.getAll()) this.sendRow(query, this.remember(query));
    this.stopSubscription = cache.subscribe((event) => {
      const query = queryOf(event);
      if (query) this.observe(query);
      this.reconcile(cache);
    });
  }

  stop(): void {
    this.stopSubscription?.();
    this.stopSubscription = undefined;
  }

  // Sends the state of every query again, even if it did not change since the last time.
  resend(): void {
    for (const query of this.client.getQueryCache().getAll()) {
      const entry = this.seen.get(query.queryHash) ?? this.remember(query);
      entry.rowSignature = '';
      this.sendRow(query, entry);
    }
  }

  fetchCount(queryId: string): number {
    return this.seen.get(queryId)?.fetchCount ?? 0;
  }

  rows(): QueryRow[] {
    return this.client
      .getQueryCache()
      .getAll()
      .map((query) =>
        queryRow(this.client, this.clientId, query, this.fetchCount(query.queryHash), this.source),
      );
  }

  private remember(query: QueryLike): Seen {
    const seen: Seen = {
      key: formatQueryKey(query.queryKey),
      fetching: isFetching(query),
      invalidated: query.state.isInvalidated,
      dataUpdatedAt: query.state.dataUpdatedAt,
      errorUpdatedAt: query.state.errorUpdatedAt,
      startedAt: null,
      fetchCount: 0,
      rowSignature: '',
    };
    this.seen.set(query.queryHash, seen);
    return seen;
  }

  private event(
    query: string,
    key: string,
    phase: 'fetch-started' | 'succeeded' | 'failed' | 'invalidated' | 'removed',
    extra: { durationMs?: number; error?: string | null } = {},
  ): void {
    this.emit({
      kind: 'query',
      clientId: this.clientId,
      queryId: query,
      key,
      phase,
      durationMs: extra.durationMs ?? null,
      error: extra.error ?? null,
      timestamp: this.now(),
    });
  }

  private observe(query: QueryLike): void {
    const id = query.queryHash;
    const state = query.state;
    const fetching = isFetching(query);
    let entry = this.seen.get(id);
    if (!entry) {
      // First time this query is seen: it counts as not fetching and not invalid before, so a
      // fetch that is already running is reported. The stored entry is the one that is updated.
      entry = this.remember(query);
      entry.fetching = false;
      entry.invalidated = false;
    }
    const key = entry.key;
    let failed = false;
    if (fetching && !entry.fetching) {
      entry.startedAt = this.now();
      entry.fetchCount += 1;
      this.event(id, key, 'fetch-started');
    } else if (!fetching && entry.fetching) failed = this.settle(id, entry, query);
    // React Query 5 flags a query invalid when its fetch fails; that is the failure, not an
    // invalidation anyone asked for, and the timeline already says "Failed".
    if (state.isInvalidated && !entry.invalidated && !failed) this.event(id, key, 'invalidated');
    entry.fetching = fetching;
    entry.invalidated = state.isInvalidated;
    entry.dataUpdatedAt = state.dataUpdatedAt;
    entry.errorUpdatedAt = state.errorUpdatedAt;
    this.sendRow(query, entry);
  }

  // Reports the query's state, but only when it differs from the one reported last.
  private sendRow(query: QueryLike, entry: Seen): void {
    const row = queryRow(this.client, this.clientId, query, entry.fetchCount, this.source);
    const signature = JSON.stringify(row);
    if (signature === entry.rowSignature) return;
    entry.rowSignature = signature;
    this.emit({ kind: 'row', clientId: this.clientId, row, timestamp: this.now() });
  }

  // A fetch ended: failed, succeeded, or was cancelled (reported as neither). True when failed.
  private settle(id: string, entry: Seen, query: QueryLike): boolean {
    const state = query.state;
    const durationMs = entry.startedAt === null ? 0 : this.now() - entry.startedAt;
    entry.startedAt = null;
    if (state.errorUpdatedAt > entry.errorUpdatedAt) {
      this.event(id, entry.key, 'failed', { durationMs, error: describeError(state.error) });
      return true;
    }
    if (state.dataUpdatedAt > entry.dataUpdatedAt)
      this.event(id, entry.key, 'succeeded', { durationMs });
    return false;
  }

  private reconcile(cache: QueryCacheLike): void {
    const live = cache.getAll();
    if (live.length === this.seen.size) return;
    const present = new Set(live.map((query) => query.queryHash));
    for (const [id, entry] of [...this.seen]) {
      if (present.has(id)) continue;
      this.seen.delete(id);
      this.event(id, entry.key, 'removed');
    }
  }
}
