import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { immer as immer4 } from 'zustand4/middleware/immer';
import { immer as immer5 } from 'zustand5/middleware/immer';
import { createJSONStorage as json4, persist as persist4 } from 'zustand4/middleware';
import { createJSONStorage as json5, persist as persist5 } from 'zustand5/middleware';
import create3 from 'zustand3/vanilla';
import { createStore as create4 } from 'zustand4/vanilla';
import { createStore as create5 } from 'zustand5/vanilla';
import { resetStateStoreHub } from './zustand-harness';
import { trackStore } from '../packages/plugins/zustand/src/track';
import type { TrackMeta } from '@bkbdev/core/plugin';
import type { TrackableStore } from '../packages/plugins/zustand/src/track';
import { droppedUpdateCount, listStores, onStoreUpdate } from '../packages/plugins/zustand/src/hub';
import type { StoreUpdate } from '../packages/protocol/src/state-store-provider';

interface CartState {
  items: string[];
  count: number;
  label: string;
  token: { value: string };
  addItem: (item: string) => void;
  rename: (label: string) => void;
  loadLater: () => Promise<void>;
  actions: { reset: () => void };
}
type SetState = (partial: Partial<CartState> | ((state: CartState) => Partial<CartState>)) => void;
type Initializer = (set: SetState, get: () => CartState) => CartState;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const cartInitializer: Initializer = (set, get) => ({
  items: [],
  count: 0,
  label: '',
  token: { value: 'a' },
  addItem: (item) => set((state) => ({ items: [...state.items, item], count: state.count + 1 })),
  rename: (label) => set({ label }),
  loadLater: async () => {
    await sleep(10);
    set({ count: get().count + 10 });
  },
  actions: { reset: () => set({ items: [], count: 0 }) },
});

const versions: Array<
  [string, (init: Initializer) => TrackableStore & { getState: () => CartState }]
> = [
  ['zustand 3', (init) => create3<CartState>(init as never)],
  ['zustand 4', (init) => create4<CartState>()(init as never)],
  ['zustand 5', (init) => create5<CartState>()(init as never)],
];
const meta: TrackMeta = { variable: 'useCartStore', file: 'src/cart.ts', line: 4, column: 20 };

// The store's state, narrowed: TrackableStore only promises `unknown`.
function cart(store: TrackableStore): CartState {
  return store.getState() as CartState;
}

describe.each(versions)('%s', (_name, make) => {
  let updates: StoreUpdate[];
  let stop: () => void;
  beforeEach(() => {
    resetStateStoreHub();
    updates = [];
    stop = onStoreUpdate((update) => updates.push(update));
  });
  afterEach(() => stop());

  it('names the store after its variable and labels a plain action', () => {
    const store = trackStore(make(cartInitializer), meta);
    cart(store).addItem('milk');
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({
      store: 'cart',
      storeId: 'cart',
      action: 'addItem',
      duringAsyncAction: false,
      source: { file: 'src/cart.ts', line: 4, column: 20 },
    });
    expect(updates[0]?.changes.map((change) => [change.path, change.kind])).toEqual([
      ['items[0]', 'added'],
      ['count', 'changed'],
    ]);
  });

  it('does not report the wrapping of the actions as an update', () => {
    trackStore(make(cartInitializer), meta);
    expect(updates).toEqual([]);
  });

  it('labels an action held one level down and an update from outside', () => {
    const store = trackStore(make(cartInitializer), meta);
    cart(store).addItem('milk');
    cart(store).actions.reset();
    store.setState({ label: 'from outside' } as never);
    expect(updates.map((update) => update.action)).toEqual([
      'addItem',
      'actions.reset',
      'setState',
    ]);
  });

  it('keeps the action label through an async action and clears it afterwards', async () => {
    const store = trackStore(make(cartInitializer), meta);
    const pending = cart(store).loadLater();
    store.setState({ label: 'during' } as never);
    await pending;
    store.setState({ label: 'after' } as never);
    expect(updates.map((update) => [update.action, update.duringAsyncAction])).toEqual([
      ['loadLater', true],
      ['loadLater', true],
      ['setState', false],
    ]);
  });

  it('shows the values of a credential-like key', () => {
    const store = trackStore(make(cartInitializer), meta);
    store.setState({ token: { value: 'b' } } as never);
    expect(updates[0]?.changes).toEqual([
      {
        path: 'token.value',
        kind: 'changed',
        before: { status: 'available', format: 'javascript-preview', text: '"a"' },
        after: { status: 'available', format: 'javascript-preview', text: '"b"' },
      },
    ]);
  });

  it('tracks a store once however often it is passed in', () => {
    const store = trackStore(trackStore(make(cartInitializer), meta), meta);
    cart(store).rename('x');
    expect(updates).toHaveLength(1);
    expect(listStores()).toHaveLength(1);
  });
});

interface Counter {
  n: number;
  list: string[];
  bump: () => void;
  push: (item: string) => void;
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  } as Storage;
}

describe('middleware', () => {
  beforeEach(() => resetStateStoreHub());

  it('labels immer drafts and persisted stores on zustand 4', () => {
    const updates: StoreUpdate[] = [];
    onStoreUpdate((update) => updates.push(update));
    const store = trackStore(
      create4<Counter>()(
        persist4(
          immer4((set) => ({
            n: 0,
            list: [],
            bump: () => set((draft) => void (draft.n += 1)),
            push: (item) => set((draft) => void draft.list.push(item)),
          })),
          { name: 'counter', storage: json4(() => memoryStorage()) },
        ),
      ),
      { variable: 'counterStore', file: 'a.ts', line: 1, column: 1 },
    );
    store.getState().bump();
    store.getState().push('x');
    expect(updates.map((update) => [update.store, update.action])).toEqual([
      ['counter', 'bump'],
      ['counter', 'push'],
    ]);
    expect(updates[1]?.changes[0]).toMatchObject({ path: 'list[0]', kind: 'added' });
  });

  it('labels immer drafts and persisted stores on zustand 5', () => {
    const updates: StoreUpdate[] = [];
    onStoreUpdate((update) => updates.push(update));
    const store = trackStore(
      create5<Counter>()(
        persist5(
          immer5((set) => ({
            n: 0,
            list: [],
            bump: () => set((draft) => void (draft.n += 1)),
            push: (item) => set((draft) => void draft.list.push(item)),
          })),
          { name: 'counter', storage: json5(() => memoryStorage()) },
        ),
      ),
      { variable: 'counterStore', file: 'a.ts', line: 1, column: 1 },
    );
    store.getState().bump();
    expect(updates.map((update) => update.action)).toEqual(['bump']);
    expect(updates[0]?.changes[0]).toMatchObject({ path: 'n', kind: 'changed' });
  });
});

describe('the hub', () => {
  beforeEach(() => resetStateStoreHub());

  it('delivers updates made before anyone listened, once', () => {
    const store = trackStore(create5<CartState>()(cartInitializer as never), meta);
    cart(store).addItem('early');
    const seen: StoreUpdate[] = [];
    const stop = onStoreUpdate((update) => seen.push(update));
    expect(seen.map((update) => update.action)).toEqual(['addItem']);
    stop();
    const again: StoreUpdate[] = [];
    onStoreUpdate((update) => again.push(update))();
    expect(again).toEqual([]);
  });

  it('keeps a bounded backlog and counts what it dropped', () => {
    const store = trackStore(create5<CartState>()(cartInitializer as never), meta);
    for (let index = 0; index < 250; index++) cart(store).rename('n' + index);
    expect(droppedUpdateCount()).toBe(50);
    const seen: StoreUpdate[] = [];
    onStoreUpdate((update) => seen.push(update))();
    expect(seen).toHaveLength(200);
  });

  it('names stores without a variable by their place and numbers duplicates', () => {
    const where = { variable: null, file: 'src/factory.ts', line: 9, column: 3 };
    trackStore(create5<CartState>()(cartInitializer as never), where);
    trackStore(create5<CartState>()(cartInitializer as never), where);
    expect(listStores().map((info) => info.storeId)).toEqual([
      'src/factory.ts:9',
      'src/factory.ts:9#2',
    ]);
  });

  it('does nothing in a release build', () => {
    const holder = globalThis as { __DEV__?: boolean };
    holder.__DEV__ = false;
    try {
      const store = create5<CartState>()(cartInitializer as never);
      const before = cart(store).addItem;
      expect(trackStore(store, meta)).toBe(store);
      expect(cart(store).addItem).toBe(before);
      expect(listStores()).toEqual([]);
    } finally {
      Reflect.deleteProperty(globalThis, '__DEV__');
    }
  });
});
