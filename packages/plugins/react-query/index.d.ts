import type { BkbPlugin } from '@bkbdev/core/register';
import type { TrackMeta } from '@bkbdev/core/plugin';

export type { TrackMeta } from '@bkbdev/core/plugin';

// The part of a QueryClient the plugin uses; the clients of react-query 3 and
// @tanstack/react-query 4 and 5 all satisfy it.
export interface TrackableQueryClient {
  getQueryCache: () => unknown;
  getMutationCache: () => unknown;
  refetchQueries: (filters: object, options?: object) => Promise<unknown>;
  invalidateQueries: (filters: object, options?: object) => Promise<unknown>;
}

// Reports the client's queries, mutations, window focus and network returns to BKB and returns
// the same client. The Babel plugin adds this call around `new QueryClient(...)`; call it yourself
// only for a client it cannot see.
export function trackQueryClient<T extends TrackableQueryClient>(client: T, meta?: TrackMeta): T;
export function onCacheEvent(listener: (event: unknown) => void): () => void;
export function droppedCacheEvents(): number;

declare const plugin: BkbPlugin;
export default plugin;
