import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runQueryAction } from '../packages/plugins/react-query/src/actions';
import type { CacheEvent, QueryActionResult } from '../packages/protocol/src/query-cache-provider';
import { libraries, sleep } from './react-query-harness';
import type { Library, TestClient } from './react-query-harness';

// Refetch and Invalidate against the real libraries. The guards come from measurements: see
// "Refetch and Invalidate" in docs/SDK-SPIKE-RESULTS.md.
function useActions(library: Library): {
  client: () => TestClient;
  events: () => CacheEvent[];
  calls: () => Record<string, number>;
  observe: (name: string, options?: object, ms?: number) => void;
  act: (action: 'refetch' | 'invalidate', name: string) => QueryActionResult;
  forget: () => void;
} {
  let client: TestClient;
  let events: CacheEvent[];
  let calls: Record<string, number>;
  let stops: Array<() => void>;
  beforeEach(() => {
    client = library.create();
    events = [];
    calls = {};
    stops = [];
  });
  afterEach(() => stops.forEach((stop) => stop()));
  const idOf = (name: string): string =>
    client
      .getQueryCache()
      .getAll()
      .find((query) => (query.queryKey as unknown[])[0] === name)?.queryHash ?? '';
  return {
    client: () => client,
    events: () => events,
    calls: () => calls,
    observe: (name, options = {}, ms = 5) => {
      const queryFn = async (): Promise<string> => {
        calls[name] = (calls[name] ?? 0) + 1;
        await sleep(ms);
        return name;
      };
      stops.push(library.observe(client, { queryKey: [name], queryFn, ...options }));
    },
    act: (action, name) =>
      runQueryAction(client, 'client', action, idOf(name), (event) => void events.push(event)),
    // Drops the last observer, leaving its query in the cache with nothing using it.
    forget: () => stops.pop()?.(),
  };
}

describe.each(libraries)('$name refetch', (library: Library) => {
  const t = useActions(library);

  it('refetches one active query, reports the request and leaves others alone', async () => {
    t.observe('a');
    t.observe('b');
    await sleep(40);
    expect(t.act('refetch', 'a')).toEqual({ outcome: 'done', fetchStarted: true });
    await sleep(40);
    expect(t.calls()).toEqual({ a: 2, b: 1 });
    expect(t.events()).toMatchObject([{ kind: 'request', action: 'refetch', key: "['a']" }]);
  });

  it('refuses a query filled with setQueryData, which a refetch would break', async () => {
    t.client().setQueryData(['loose'], 'seed');
    expect(t.act('refetch', 'loose').outcome).toBe('refused');
    await sleep(20);
    expect(t.client().getQueryCache().getAll()[0]?.state.status).toBe('success');
    expect(t.events()).toEqual([]);
  });

  it('refuses a disabled query in every version, including the one that would run it', async () => {
    t.observe('off', { enabled: false });
    await sleep(20);
    expect(t.act('refetch', 'off').outcome).toBe('refused');
    await sleep(20);
    expect(t.calls().off ?? 0).toBe(0);
  });

  it('refuses a second refetch while the first is still running', async () => {
    t.observe('slow', {}, 60);
    await sleep(100);
    expect(t.act('refetch', 'slow').outcome).toBe('done');
    expect(t.act('refetch', 'slow')).toMatchObject({
      outcome: 'refused',
      reason: 'The query is already fetching.',
    });
    await sleep(100);
    expect(t.calls().slow).toBe(2);
  });

  it('refuses a query that no longer exists', () => {
    const result = runQueryAction(t.client(), 'client', 'refetch', 'missing', () => undefined);
    expect(result).toEqual({ outcome: 'refused', reason: 'The query no longer exists.' });
  });
});

describe.each(libraries)('$name invalidate', (library: Library) => {
  const t = useActions(library);

  it('invalidates an active query, which then refetches itself', async () => {
    t.observe('a');
    await sleep(40);
    expect(t.act('invalidate', 'a')).toEqual({ outcome: 'done', fetchStarted: true });
    await sleep(40);
    expect(t.calls().a).toBe(2);
  });

  it('only marks an inactive query stale and says no fetch started', async () => {
    t.observe('gone');
    await sleep(40);
    t.forget();
    await sleep(20);
    expect(t.act('invalidate', 'gone')).toEqual({ outcome: 'done', fetchStarted: false });
    await sleep(40);
    expect(t.calls().gone).toBe(1);
    expect(t.client().getQueryCache().getAll()[0]?.state.isInvalidated).toBe(true);
  });
});
