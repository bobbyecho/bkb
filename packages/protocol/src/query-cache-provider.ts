import type { ValuePreview } from './value-preview';
import type { StateSource } from './state-store-provider';

// What the React Query plugin reports about the query clients of an app.

// The state of one query in words a developer uses. `fetching` and `paused` come from the
// fetch status, `error` from the last result, `inactive` means nothing observes the query and
// `idle` that it is observed but has no data and is not fetching (for example a disabled query).
export type QueryStatus = 'fetching' | 'paused' | 'error' | 'inactive' | 'idle' | 'stale' | 'fresh';

export interface QueryRow {
  clientId: string;
  // The query's own hash: stable for a key, used to address Refetch and Invalidate.
  queryId: string;
  // The key as it is written in code: ['todos', { page: 2 }].
  key: string;
  status: QueryStatus;
  observers: number;
  fetchCount: number;
  // When the data was last set, in epoch milliseconds, or null while there is none.
  updatedAt: number | null;
  // Whether BKB may ask for a refetch now. False without a usable queryFn or when every
  // observer is disabled: refetching such a query would break it or do nothing.
  refetchable: boolean;
  // Where the query client is created; null when the Babel plugin did not wrap the call.
  source: StateSource | null;
}

export type QueryPhase = 'fetch-started' | 'succeeded' | 'failed' | 'invalidated' | 'removed';
export type MutationPhase = 'started' | 'succeeded' | 'failed';

interface CacheEventBase {
  clientId: string;
  timestamp: number;
}

export type CacheEvent =
  // The query's current state, sent whenever it changes; the desktop keeps the latest per query.
  | (CacheEventBase & { kind: 'row'; row: QueryRow })
  | (CacheEventBase & {
      kind: 'query';
      queryId: string;
      key: string;
      phase: QueryPhase;
      durationMs: number | null;
      error: string | null;
    })
  | (CacheEventBase & {
      kind: 'mutation';
      mutationId: number;
      name: string;
      phase: MutationPhase;
      variables: ValuePreview | null;
      durationMs: number | null;
      error: string | null;
    })
  // The window regained focus, or the network came back: the moments React Query refetches on.
  | (CacheEventBase & { kind: 'focus' })
  | (CacheEventBase & { kind: 'online' })
  // An action the developer asked for from BKB, so the timeline shows its cause.
  | (CacheEventBase & {
      kind: 'request';
      action: 'refetch' | 'invalidate';
      queryId: string;
      key: string;
    });

export type QueryAction = 'refetch' | 'invalidate';

// How the app answered a Refetch or Invalidate request.
export type QueryActionResult =
  { outcome: 'done'; fetchStarted: boolean } | { outcome: 'refused'; reason: string };
