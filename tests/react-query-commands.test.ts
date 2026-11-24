import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleQueryCommand } from '../packages/plugins/react-query/src/commands';
import { onCacheEvent } from '../packages/plugins/react-query/src/hub';
import { trackQueryClient } from '../packages/plugins/react-query/src/track';
import type { CacheEvent } from '../packages/protocol/src/query-cache-provider';
import { libraries, resetQueryCacheHub, sleep } from './react-query-harness';
import type { Library, TestClient } from './react-query-harness';

const meta = { variable: 'queryClient', file: 'src/client.ts', line: 1, column: 1 };

// What a developer's app would hold: a tracked client with one observed query.
function useApp(library: Library): {
  client: () => TestClient;
  events: () => CacheEvent[];
  fetches: () => number;
  command: (operation: string, name: string, clientId?: string) => object;
} {
  let client: TestClient;
  let events: CacheEvent[];
  let fetches: number;
  let stops: Array<() => void>;
  beforeEach(() => {
    resetQueryCacheHub();
    events = [];
    fetches = 0;
    stops = [onCacheEvent((event) => events.push(event))];
    client = trackQueryClient(library.create(), meta);
    stops.push(
      library.observe(client, {
        queryKey: ['user'],
        queryFn: () => {
          fetches += 1;
          return Promise.resolve({ name: 'Ada', password: 'hunter2', roles: ['admin'] });
        },
      }),
    );
  });
  afterEach(() => {
    stops.forEach((stop) => stop());
    resetQueryCacheHub();
  });
  const queryId = (name: string): string =>
    client
      .getQueryCache()
      .getAll()
      .find((query) => (query.queryKey as unknown[])[0] === name)?.queryHash ?? '';
  return {
    client: () => client,
    events: () => events,
    fetches: () => fetches,
    command: (operation, name, clientId = 'queryClient') => ({
      operation,
      clientId,
      queryId: queryId(name),
    }),
  };
}

describe.each(libraries)('$name reading query data', (library: Library) => {
  const app = useApp(library);

  it('reads a query’s data with credential fields redacted, without touching the query', async () => {
    await sleep(40);
    const result = handleQueryCommand(app.command('read-data', 'user'));
    expect(result).toMatchObject({ outcome: 'data', truncated: false });
    const text = JSON.stringify((result as { data: unknown }).data);
    expect(text).toContain('Ada');
    expect(text).toContain('admin');
    expect(text).not.toContain('hunter2');
    expect(app.fetches()).toBe(1);
  });

  it('marks big data as truncated', async () => {
    const rows = Array.from({ length: 500 }, (_, index) => ({
      id: index,
      title: 'item '.repeat(10),
    }));
    app.client().setQueryData(['big'], rows);
    await sleep(40);
    expect(handleQueryCommand(app.command('read-data', 'big'))).toMatchObject({
      outcome: 'data',
      truncated: true,
    });
  });

  it('refuses a query that does not exist', () => {
    const missing = { operation: 'read-data', clientId: 'queryClient', queryId: 'missing' };
    expect(handleQueryCommand(missing)).toMatchObject({
      outcome: 'refused',
      reason: 'The query no longer exists.',
    });
  });
});

describe.each(libraries)('$name refetch, invalidate and refusals', (library: Library) => {
  const app = useApp(library);

  it('refetches and invalidates through the guarded actions and reports each request', async () => {
    await sleep(40);
    expect(handleQueryCommand(app.command('refetch', 'user'))).toEqual({
      outcome: 'done',
      fetchStarted: true,
    });
    await sleep(40);
    expect(handleQueryCommand(app.command('invalidate', 'user'))).toEqual({
      outcome: 'done',
      fetchStarted: true,
    });
    await sleep(40);
    expect(app.fetches()).toBe(3);
    const requests = app.events().filter((event) => event.kind === 'request');
    expect(requests.map((event) => (event.kind === 'request' ? event.action : ''))).toEqual([
      'refetch',
      'invalidate',
    ]);
  });

  it('refuses requests it does not understand', async () => {
    await sleep(40);
    const refused = { outcome: 'refused' };
    const valid = { operation: 'refetch', clientId: 'queryClient', queryId: 'q' };
    expect(handleQueryCommand(null)).toMatchObject(refused);
    expect(handleQueryCommand('refetch')).toMatchObject(refused);
    expect(handleQueryCommand({ ...valid, operation: 'explode' })).toMatchObject(refused);
    expect(handleQueryCommand({ ...valid, clientId: '' })).toMatchObject(refused);
    expect(handleQueryCommand({ ...valid, queryId: 'x'.repeat(600) })).toMatchObject(refused);
    expect(app.fetches()).toBe(1);
  });

  it('sends every query row again on resync, even though nothing changed', async () => {
    await sleep(40);
    const rows = () => app.events().filter((event) => event.kind === 'row').length;
    const before = rows();
    expect(handleQueryCommand({ operation: 'resync', clientId: 'queryClient' })).toEqual({
      outcome: 'done',
      fetchStarted: false,
    });
    expect(rows()).toBe(before + 1);
    expect(handleQueryCommand({ operation: 'resync', clientId: 'other' })).toMatchObject({
      outcome: 'refused',
    });
  });

  it('refuses a client that is not tracked', async () => {
    await sleep(40);
    expect(handleQueryCommand(app.command('refetch', 'user', 'other'))).toMatchObject({
      outcome: 'refused',
      reason: 'That query client is not tracked.',
    });
    expect(app.fetches()).toBe(1);
  });
});
