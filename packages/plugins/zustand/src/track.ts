import { createActionTracker } from './actions';
import { clip } from './text';
import { diffState } from './diff';
import { publishUpdate, registerStore } from './hub';
import type { StateSource } from '../../../protocol/src/state-store-provider';

// The part of a Zustand store the plugin relies on. It is the same in zustand 3, 4 and 5, with
// or without middleware, because the plugin only watches the finished store.
export interface TrackableStore {
  getState: () => unknown;
  // `replace?: never` accepts zustand's overloads (`replace?: false` and `replace: true`).
  setState: (partial: never, replace?: never) => void;
  subscribe: (listener: (state: unknown, previous: unknown) => void) => () => void;
}

// What the Babel plugin knows about the call that created the store.
export interface TrackMeta {
  variable: string | null;
  file: string | null;
  line: number | null;
  column: number | null;
}

declare const __DEV__: boolean | undefined;
const tracked = new WeakSet<object>();

function sourceOf(meta: TrackMeta | undefined): StateSource | null {
  if (!meta || meta.file === null || meta.line === null) return null;
  return { file: meta.file, line: meta.line, column: meta.column ?? 1 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Reports every state change of the store to BKB, labelled with the action that caused it, and
// returns the same store. Calling it again for a store it already tracks does nothing, and in a
// release build it does nothing at all.
export function trackStore<T extends TrackableStore>(store: T, meta?: TrackMeta): T {
  if (typeof __DEV__ !== 'undefined' && !__DEV__) return store;
  if (tracked.has(store)) return store;
  tracked.add(store);
  const source = sourceOf(meta);
  const info = registerStore(meta ? meta.variable : null, source);
  const actions = createActionTracker();
  // Wrapping happens before the subscription below, so it is not reported as an update.
  try {
    const state = store.getState();
    const patch = isRecord(state) ? actions.patchFor(state) : {};
    if (Object.keys(patch).length) store.setState(patch as never);
  } catch {
    /* Without wrappers every update is still reported, labelled setState. */
  }
  store.subscribe((state, previous) => {
    const diff = diffState(previous, state);
    if (!diff.changes.length && !diff.omittedChanges) return;
    const action = actions.current();
    publishUpdate({
      storeId: info.storeId,
      store: info.store,
      action: clip(action ? action.name : 'setState', 128),
      duringAsyncAction: action ? action.isAsync : false,
      changes: diff.changes,
      omittedChanges: diff.omittedChanges,
      timestamp: Date.now(),
      source,
    });
  });
  return store;
}
