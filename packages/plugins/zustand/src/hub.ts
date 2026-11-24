import { clip } from './text';
import type {
  StateSource,
  StoreInfo,
  StoreUpdate,
} from '../../../protocol/src/state-store-provider';

// The hub lives on the global object, not in this module: Metro can load the package once for
// the project's own import and once for the registration, and both must share one set of stores.
const HUB_KEY = '__BKB_STATE_STORES_V1__';
const BACKLOG_LIMIT = 200;

type Listener = (update: StoreUpdate) => void;

interface Hub {
  stores: Map<string, StoreInfo>;
  labelCounts: Map<string, number>;
  listeners: Set<Listener>;
  // Updates made before anything listens (the app starts before BKB connects), oldest dropped.
  backlog: StoreUpdate[];
  droppedUpdates: number;
}

declare const global: { __BKB_STATE_STORES_V1__?: Hub };

function hub(): Hub {
  const existing = global[HUB_KEY];
  if (existing) return existing;
  const created: Hub = {
    stores: new Map(),
    labelCounts: new Map(),
    listeners: new Set(),
    backlog: [],
    droppedUpdates: 0,
  };
  global[HUB_KEY] = created;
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

export function registerStore(variable: string | null, source: StateSource | null): StoreInfo {
  const state = hub();
  const label = storeLabel(variable, source);
  const count = (state.labelCounts.get(label) ?? 0) + 1;
  state.labelCounts.set(label, count);
  const info: StoreInfo = {
    storeId: count === 1 ? label : label + '#' + count,
    store: label,
    source,
  };
  state.stores.set(info.storeId, info);
  return info;
}

export function listStores(): StoreInfo[] {
  return [...hub().stores.values()];
}

export function publishUpdate(update: StoreUpdate): void {
  const state = hub();
  if (!state.listeners.size) {
    state.backlog.push(update);
    if (state.backlog.length > BACKLOG_LIMIT) {
      state.backlog.shift();
      state.droppedUpdates += 1;
    }
    return;
  }
  for (const listener of [...state.listeners]) {
    try {
      listener(update);
    } catch {
      /* A failing listener must not interrupt the application's state update. */
    }
  }
}

// Listens to every store update. Updates made before the first listener are delivered first.
export function onStoreUpdate(listener: Listener): () => void {
  const state = hub();
  state.listeners.add(listener);
  const pending = state.backlog.splice(0);
  for (const update of pending) listener(update);
  return () => {
    state.listeners.delete(listener);
  };
}

export function droppedUpdateCount(): number {
  return hub().droppedUpdates;
}
