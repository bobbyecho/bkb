import type { BkbPlugin } from '@bkb/core/register';
import type { ValuePreview } from '@bkb/core/preview';

export interface TrackableStore {
  getState: () => unknown;
  setState: (partial: never, replace?: never) => void;
  subscribe: (listener: (state: unknown, previous: unknown) => void) => () => void;
}

export interface TrackMeta {
  variable: string | null;
  file: string | null;
  line: number | null;
  column: number | null;
}

export interface StateChange {
  path: string;
  kind: 'changed' | 'added' | 'removed';
  before: ValuePreview | null;
  after: ValuePreview | null;
}

export interface StoreUpdate {
  storeId: string;
  store: string;
  action: string;
  duringAsyncAction: boolean;
  changes: StateChange[];
  omittedChanges: number;
  timestamp: number;
  source: { file: string; line: number; column: number } | null;
}

export interface StoreInfo {
  storeId: string;
  store: string;
  source: { file: string; line: number; column: number } | null;
}

// Reports the store's state changes to BKB and returns the same store. The Babel plugin adds
// this call around `create` and `createStore`; call it yourself only for a store it cannot see.
export function trackStore<T extends TrackableStore>(store: T, meta?: TrackMeta): T;
export function onStoreUpdate(listener: (update: StoreUpdate) => void): () => void;
export function listStores(): StoreInfo[];
export function droppedUpdateCount(): number;

declare const plugin: BkbPlugin;
export default plugin;
