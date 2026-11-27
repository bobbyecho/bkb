import { createEventHub } from '@bkbdev/core/plugin';
import type { QueryClientLike } from './types';
import type { QueryWatcher } from './watcher';
import type { CacheEvent } from '../../../protocol/src/query-cache-provider';

// Like the Zustand plugin, the clients and the events live on the global object: Metro can load
// the package once for the project's own import and once for the registration.
const REGISTRY_KEY = '__BKB_QUERY_CLIENTS_V1__';

export interface TrackedClient {
  clientId: string;
  client: QueryClientLike;
  watcher: QueryWatcher;
}

interface Registry {
  clients: Map<string, TrackedClient>;
  labelCounts: Map<string, number>;
}

declare const global: { __BKB_QUERY_CLIENTS_V1__?: Registry };

const events = createEventHub<CacheEvent>('__BKB_QUERY_CACHE_EVENTS_V1__');

function registry(): Registry {
  const existing = global[REGISTRY_KEY];
  if (existing) return existing;
  const created: Registry = { clients: new Map(), labelCounts: new Map() };
  global[REGISTRY_KEY] = created;
  return created;
}

// A client is named after its variable (`queryClient`); one made without a variable is named by
// the place that creates it. Two with the same name are numbered.
export function clientLabel(
  variable: string | null,
  file: string | null,
  line: number | null,
): string {
  const base =
    variable ?? (file !== null && line !== null ? file.slice(-120) + ':' + line : 'client');
  return base.slice(0, 128);
}

export function reserveClientId(label: string): string {
  const state = registry();
  const count = (state.labelCounts.get(label) ?? 0) + 1;
  state.labelCounts.set(label, count);
  return count === 1 ? label : label + '#' + count;
}

export function rememberClient(tracked: TrackedClient): void {
  registry().clients.set(tracked.clientId, tracked);
}

export function trackedClients(): TrackedClient[] {
  return [...registry().clients.values()];
}

export const publishCacheEvent = events.publish;
export const onCacheEvent = events.subscribe;
export const droppedCacheEvents = events.droppedCount;
