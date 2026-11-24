import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QueryWatcher } from '../packages/plugins/react-query/src/watcher';
import { MutationWatcher } from '../packages/plugins/react-query/src/mutations';
import type { CacheEvent } from '../packages/protocol/src/query-cache-provider';
import { failing, libraries, sleep, slowValue } from './react-query-harness';
import type { Library, TestClient } from './react-query-harness';

// A fresh client, an event list and a cleanup list for every test of one library.
function useContext(library: Library): {
  client: () => TestClient;
  events: () => CacheEvent[];
  watchQueries: () => QueryWatcher;
  watchMutations: () => void;
  keep: (stop: () => void) => void;
} {
  let client: TestClient;
  let events: CacheEvent[];
  let stops: Array<() => void>;
  beforeEach(() => {
    client = library.create();
    events = [];
    stops = [];
  });
  afterEach(() => stops.forEach((stop) => stop()));
  const keep = (stop: () => void): void => void stops.push(stop);
  return {
    client: () => client,
    events: () => events,
    keep,
    watchQueries: () => {
      const watcher = new QueryWatcher(client, 'client', (event) => events.push(event));
      watcher.start();
      keep(() => watcher.stop());
      return watcher;
    },
    watchMutations: () => {
      const watcher = new MutationWatcher(client.getMutationCache(), 'client', (event) =>
        events.push(event),
      );
      watcher.start();
      keep(() => watcher.stop());
    },
  };
}

const phasesOf = (events: CacheEvent[]): string[] =>
  events.map((event) =>
    event.kind === 'query' || event.kind === 'mutation' ? event.phase : event.kind,
  );

describe.each(libraries)('$name queries', (library) => {
  const context = useContext(library);

  it('reports a fetch from start to success with its duration', async () => {
    const watcher = context.watchQueries();
    context.keep(
      library.observe(context.client(), {
        queryKey: ['todos', { page: 1 }],
        queryFn: slowValue(15, [1]),
      }),
    );
    await sleep(80);
    expect(phasesOf(context.events())).toEqual(['fetch-started', 'succeeded']);
    const done = context.events()[1];
    expect(done).toMatchObject({ key: "['todos', { page: 1 }]", error: null });
    expect(done?.kind === 'query' && done.durationMs).toBeGreaterThanOrEqual(0);
    expect(watcher.fetchCount(watcher.rows()[0]?.queryId ?? '')).toBe(1);
  });

  it('reports a failed fetch with the error message and no invalidation', async () => {
    context.watchQueries();
    context.keep(
      library.observe(context.client(), {
        queryKey: ['bad'],
        retry: false,
        queryFn: failing('boom'),
      }),
    );
    await sleep(60);
    expect(phasesOf(context.events())).toEqual(['fetch-started', 'failed']);
    expect(context.events()[1]).toMatchObject({ error: 'boom' });
  });

  it('reports invalidation and removal', async () => {
    context.watchQueries();
    context.client().setQueryData(['seed'], 1);
    await sleep(40);
    await context.client().invalidateQueries({ queryKey: ['seed'], exact: true });
    await sleep(40);
    context.client().removeQueries({ queryKey: ['seed'], exact: true });
    await sleep(40);
    expect(phasesOf(context.events())).toEqual(['invalidated', 'removed']);
  });

  it('does not report the queries that existed before it started', async () => {
    context.client().setQueryData(['old'], 1);
    const watcher = context.watchQueries();
    await sleep(40);
    expect(context.events()).toEqual([]);
    expect(watcher.rows().map((row) => row.key)).toEqual(["['old']"]);
  });

  it('describes each query in the words a developer uses', async () => {
    const watcher = context.watchQueries();
    const client = context.client();
    context.keep(
      library.observe(client, { queryKey: ['live'], staleTime: 60000, queryFn: slowValue(1, 1) }),
    );
    context.keep(
      library.observe(client, { queryKey: ['bad'], retry: false, queryFn: failing('x') }),
    );
    client.setQueryData(['loose'], 1);
    await sleep(60);
    const byKey = Object.fromEntries(watcher.rows().map((row) => [row.key, row]));
    expect(byKey["['live']"]).toMatchObject({ status: 'fresh', observers: 1, refetchable: true });
    expect(byKey["['bad']"]).toMatchObject({ status: 'error' });
    expect(byKey["['loose']"]).toMatchObject({
      status: 'inactive',
      observers: 0,
      refetchable: false,
    });
  });
});

describe.each(libraries)('$name mutations', (library) => {
  const context = useContext(library);

  it('reports a mutation with its variables and its result', async () => {
    context.watchMutations();
    await library.mutate(
      context.client(),
      { mutationKey: ['addTodo'], mutationFn: slowValue(10, 1) },
      { title: 'Buy milk', password: 'hunter2' },
    );
    await sleep(40);
    expect(phasesOf(context.events())).toEqual(['started', 'succeeded']);
    const started = context.events()[0];
    expect(started).toMatchObject({ name: "['addTodo']" });
    const text =
      started?.kind === 'mutation' && started.variables?.status === 'available'
        ? started.variables.text
        : '';
    expect(text).toContain('Buy milk');
    expect(text).not.toContain('hunter2');
  });

  it('reports a failed mutation', async () => {
    context.watchMutations();
    await library
      .mutate(context.client(), { retry: false, mutationFn: failing('nope') }, 1)
      .catch(() => undefined);
    await sleep(40);
    expect(phasesOf(context.events())).toEqual(['started', 'failed']);
    expect(context.events()[1]).toMatchObject({ name: 'mutation', error: 'nope' });
  });
});
