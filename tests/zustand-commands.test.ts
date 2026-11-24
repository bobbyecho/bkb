import { beforeEach, describe, expect, it } from 'vitest';
import create3 from 'zustand3/vanilla';
import { createStore as create4 } from 'zustand4/vanilla';
import { createStore as create5 } from 'zustand5/vanilla';
import { handleStateCommand } from '../packages/plugins/zustand/src/commands';
import { listStores, MAX_TRACKED_STORES } from '../packages/plugins/zustand/src/hub';
import { withoutFunctions } from '../packages/plugins/zustand/src/state-values';
import { trackStore } from '../packages/plugins/zustand/src/track';
import type { TrackableStore } from '../packages/plugins/zustand/src/track';
import { resetStateStoreHub } from './zustand-harness';

const meta = { variable: 'useCartStore', file: 'src/cart.ts', line: 4, column: 20 };

interface State {
  items: string[];
  token: string;
  profile: { name: string; rename: () => void };
  bump: () => void;
}
const init = (): State => ({
  items: ['milk'],
  token: 'secret-token',
  profile: { name: 'Ada', rename: () => undefined },
  bump: () => undefined,
});

const versions: Array<[string, () => TrackableStore]> = [
  ['zustand 3', () => create3<State>(init as never)],
  ['zustand 4', () => create4<State>()(init as never)],
  ['zustand 5', () => create5<State>()(init as never)],
];

beforeEach(() => resetStateStoreHub());

describe.each(versions)('%s read-state', (_name, make) => {
  it('returns the state without its actions, with credentials redacted', () => {
    trackStore(make(), meta);
    const result = handleStateCommand({ operation: 'read-state', storeId: 'cart' });
    expect(result).toMatchObject({ outcome: 'data', truncated: false });
    const text = JSON.stringify((result as { data: unknown }).data);
    expect(text).toContain('milk');
    expect(text).toContain('Ada');
    expect(text).not.toContain('secret-token');
    expect(text).not.toContain('bump');
    expect(text).not.toContain('rename');
  });

  it('shows the state as it is now, not as it was when tracking started', () => {
    const store = trackStore(make(), meta);
    store.setState({ items: ['milk', 'bread'] } as never);
    const result = handleStateCommand({ operation: 'read-state', storeId: 'cart' });
    expect(JSON.stringify((result as { data: unknown }).data)).toContain('bread');
  });
});

it('marks a very large state as truncated', () => {
  const big = create5<{ rows: Array<{ id: number; text: string }> }>()(() => ({
    rows: Array.from({ length: 500 }, (_, id) => ({ id, text: 'row '.repeat(10) })),
  }));
  trackStore(big, { ...meta, variable: 'useBigStore' });
  expect(handleStateCommand({ operation: 'read-state', storeId: 'big' })).toMatchObject({
    outcome: 'data',
    truncated: true,
  });
});

it('refuses what it does not understand and a store it does not track', () => {
  const refused = { outcome: 'refused' };
  expect(handleStateCommand(null)).toMatchObject(refused);
  expect(handleStateCommand({ operation: 'write', storeId: 'cart' })).toMatchObject(refused);
  expect(handleStateCommand({ operation: 'read-state', storeId: '' })).toMatchObject(refused);
  expect(handleStateCommand({ operation: 'read-state', storeId: 'x'.repeat(300) })).toMatchObject(
    refused,
  );
  expect(handleStateCommand({ operation: 'read-state', storeId: 'nope' })).toMatchObject({
    outcome: 'refused',
    reason: 'That store is not tracked.',
  });
});

it('forgets the oldest stores past the limit so a store made in a loop does not pile up', () => {
  for (let index = 0; index < MAX_TRACKED_STORES + 5; index++)
    trackStore(
      create5<{ n: number }>()(() => ({ n: index })),
      { ...meta, variable: 'loopStore' },
    );
  const ids = listStores().map((info) => info.storeId);
  expect(ids).toHaveLength(MAX_TRACKED_STORES);
  expect(handleStateCommand({ operation: 'read-state', storeId: 'loop' })).toMatchObject({
    outcome: 'refused',
  });
  expect(
    handleStateCommand({ operation: 'read-state', storeId: ids[ids.length - 1] ?? '' }),
  ).toMatchObject({
    outcome: 'data',
  });
});

it('drops functions at every level of plain data and leaves other values alone', () => {
  const date = new Date(0);
  expect(
    withoutFunctions({
      a: 1,
      f: () => 1,
      nested: { g: () => 2, b: [1, { h: () => 3, c: 2 }] },
      date,
    }),
  ).toEqual({
    a: 1,
    nested: { b: [1, { c: 2 }] },
    date,
  });
  const trap = {
    get danger(): number {
      throw new Error('a getter must not run');
    },
    ok: 1,
  };
  expect(withoutFunctions(trap)).toEqual({ ok: 1 });
});
