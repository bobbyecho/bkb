import { trackSource } from '@bkbdev/core/plugin';
import type { TrackMeta } from '@bkbdev/core/plugin';
import { clientLabel, publishCacheEvent, rememberClient, reserveClientId } from './hub';
import { MutationWatcher } from './mutations';
import type { QueryCacheLike, QueryClientLike } from './types';
import { QueryWatcher } from './watcher';

declare const __DEV__: boolean | undefined;
const tracked = new WeakSet<object>();

// React Query calls `onFocus` and `onOnline` on the cache when the window regains focus or the
// network returns: the moments it refetches on. The calls are reported, then carried out.
function reportWakeups(cache: QueryCacheLike, clientId: string): void {
  for (const [method, kind] of [
    ['onFocus', 'focus'],
    ['onOnline', 'online'],
  ] as const) {
    const original = cache[method];
    if (typeof original !== 'function') continue;
    cache[method] = () => {
      publishCacheEvent({ kind, clientId, timestamp: Date.now() });
      original.call(cache);
    };
  }
}

// Reports the queries, mutations, focus and online events of the client to BKB and returns the
// same client. Calling it again for a client it already tracks does nothing, and in a release
// build it does nothing at all.
export function trackQueryClient<T extends QueryClientLike>(client: T, meta?: TrackMeta): T {
  if (typeof __DEV__ !== 'undefined' && !__DEV__) return client;
  if (tracked.has(client)) return client;
  tracked.add(client);
  const clientId = reserveClientId(
    clientLabel(meta?.variable ?? null, meta?.file ?? null, meta?.line ?? null),
  );
  const watcher = new QueryWatcher(
    client,
    clientId,
    publishCacheEvent,
    Date.now,
    trackSource(meta),
  );
  watcher.start();
  new MutationWatcher(client.getMutationCache(), clientId, publishCacheEvent).start();
  reportWakeups(client.getQueryCache(), clientId);
  rememberClient({ clientId, client, watcher });
  return client;
}
