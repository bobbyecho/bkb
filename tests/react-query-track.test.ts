import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TrackMeta } from '@bkbdev/core/plugin';
import { trackQueryClient } from '../packages/plugins/react-query/src/track';
import { onCacheEvent, trackedClients } from '../packages/plugins/react-query/src/hub';
import type { CacheEvent } from '../packages/protocol/src/query-cache-provider';
import { libraries, resetQueryCacheHub, sleep, slowValue } from './react-query-harness';
import type { Library } from './react-query-harness';

const meta: TrackMeta = { variable: 'queryClient', file: 'src/client.ts', line: 3, column: 22 };

// A listener on the plugin's events, started fresh for every test.
function useEvents(): () => CacheEvent[] {
  let events: CacheEvent[];
  let stop: () => void;
  beforeEach(() => {
    resetQueryCacheHub();
    events = [];
    stop = onCacheEvent((event) => events.push(event));
  });
  afterEach(() => {
    stop();
    resetQueryCacheHub();
  });
  return () => events;
}

describe.each(libraries)('$name trackQueryClient', (library: Library) => {
  const events = useEvents();

  it('reports queries and mutations of the client under its variable name', async () => {
    const client = trackQueryClient(library.create(), meta);
    const stopObserving = library.observe(client, {
      queryKey: ['todos'],
      queryFn: slowValue(5, 1),
    });
    await library.mutate(client, { mutationFn: slowValue(5, 1) }, { a: 1 });
    await sleep(60);
    stopObserving();
    expect(new Set(events().map((event) => event.clientId))).toEqual(new Set(['queryClient']));
    const kinds = new Set(events().map((event) => event.kind));
    expect(kinds).toContain('row');
    expect(kinds).toContain('query');
    expect(kinds).toContain('mutation');
    expect(trackedClients().map((tracked) => tracked.clientId)).toEqual(['queryClient']);
  });

  it('puts where the client is created on every row', async () => {
    const client = trackQueryClient(library.create(), meta);
    const stopObserving = library.observe(client, { queryKey: ['a'], queryFn: slowValue(5, 1) });
    await sleep(40);
    stopObserving();
    const rows = events().flatMap((event) => (event.kind === 'row' ? [event.row] : []));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows)
      expect(row.source).toEqual({ file: 'src/client.ts', line: 3, column: 22 });
  });

  it('reports the window regaining focus and the network returning, and still does both', () => {
    const client = library.create();
    const calls: string[] = [];
    const cache = client.getQueryCache();
    cache.onFocus = () => void calls.push('focus');
    cache.onOnline = () => void calls.push('online');
    trackQueryClient(client, meta);
    cache.onFocus();
    cache.onOnline();
    expect(calls).toEqual(['focus', 'online']);
    expect(events().map((event) => event.kind)).toEqual(['focus', 'online']);
  });
});

describe.each(libraries)('$name trackQueryClient bookkeeping', (library: Library) => {
  useEvents();

  it('tracks a client once however often it is passed in, and numbers equal names', () => {
    const client = library.create();
    trackQueryClient(trackQueryClient(client, meta), meta);
    trackQueryClient(library.create(), meta);
    expect(trackedClients().map((tracked) => tracked.clientId)).toEqual([
      'queryClient',
      'queryClient#2',
    ]);
  });

  it('names a client made without a variable by its place', () => {
    trackQueryClient(library.create(), {
      variable: null,
      file: 'src/root.tsx',
      line: 9,
      column: 1,
    });
    expect(trackedClients()[0]?.clientId).toBe('src/root.tsx:9');
  });

  it('does nothing in a release build', () => {
    const holder = globalThis as { __DEV__?: boolean };
    holder.__DEV__ = false;
    try {
      const client = library.create();
      const cache = client.getQueryCache();
      const before = cache.onFocus;
      expect(trackQueryClient(client, meta)).toBe(client);
      expect(cache.onFocus).toBe(before);
      expect(trackedClients()).toEqual([]);
    } finally {
      Reflect.deleteProperty(globalThis, '__DEV__');
    }
  });
});
