import { createEventHub } from '@bkbdev/core/plugin';
import { clip } from './text';
import type {
  StateSource,
  StoreInfo,
  StoreUpdate,
} from '../../../protocol/src/state-store-provider';

// The registry of tracked stores lives on the global object, not in this module: Metro can load
// the package once for the project's own import and once for the registration, and both must
// share one set of stores.
const REGISTRY_KEY = '__BKB_STATE_STORES_V1__';
// A store made again and again (inside a component or a factory) must not pile up for the whole
// session: past this many, the oldest is forgotten.
export const MAX_TRACKED_STORES = 64;

// All the hub needs of a store to answer a read.
export interface ReadableStore {
  getState: () => unknown;
}

interface Registry {
  stores: Map<string, StoreInfo>;
  apis: Map<string, ReadableStore>;
  labelCounts: Map<string, number>;
}

declare const global: { __BKB_STATE_STORES_V1__?: Registry };

const updates = createEventHub<StoreUpdate>('__BKB_STATE_STORE_UPDATES_V1__');

function registry(): Registry {
  const existing = global[REGISTRY_KEY];
  if (existing) return existing;
  const created: Registry = { stores: new Map(), apis: new Map(), labelCounts: new Map() };
  global[REGISTRY_KEY] = created;
  return created;
}

// `useCartStore` is shown as `cart`; a store created without a variable (inside a factory,
// as a default export) is named by the place that creates it.
export function storeLabel(variable: string | null, source: StateSource | null): string {
  if (variable) {
    const label = variable.replace(/^use(?=[A-Z])/, '').replace(/Store$/, '');
    return clip(label.charAt(0).toLowerCase() + label.slice(1) || variable, 128);
  }
  return source ? clip(source.file, 200) + ':' + source.line : 'store';
}

export function registerStore(
  variable: string | null,
  source: StateSource | null,
  store: ReadableStore,
): StoreInfo {
  const state = registry();
  const label = storeLabel(variable, source);
  const count = (state.labelCounts.get(label) ?? 0) + 1;
  state.labelCounts.set(label, count);
  const info: StoreInfo = {
    storeId: count === 1 ? label : label + '#' + count,
    store: label,
    source,
  };
  state.stores.set(info.storeId, info);
  state.apis.set(info.storeId, store);
  for (const oldest of [...state.stores.keys()].slice(
    0,
    Math.max(0, state.stores.size - MAX_TRACKED_STORES),
  )) {
    state.stores.delete(oldest);
    state.apis.delete(oldest);
  }
  return info;
}

export function readableStore(storeId: string): ReadableStore | undefined {
  return registry().apis.get(storeId);
}

export function listStores(): StoreInfo[] {
  return [...registry().stores.values()];
}

export const publishUpdate = updates.publish;
// Listens to every store update. Updates made before the first listener are delivered first.
export const onStoreUpdate = updates.subscribe;
export const droppedUpdateCount = updates.droppedCount;
