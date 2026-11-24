import { afterEach, beforeEach, expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import plugin from '../packages/plugins/react-query/src/index';
import { trackQueryClient } from '../packages/plugins/react-query/src/track';
import { cacheEventSchema } from '../packages/protocol/src/diagnostics/query-cache';
import { QUERY_CACHE_CHANNEL } from '../packages/protocol/src/plugin-channels';
import { captureLayer } from '../packages/protocol/src/capture-layer';
import type { BkbConfig } from '../packages/sdk/src/types';
import { imageProject } from './images-harness';
import { libraries, resetQueryCacheHub, sleep, slowValue } from './react-query-harness';

const library = libraries.find((candidate) => candidate.name === 'query-core 5');
if (!library) throw new Error('Missing the query-core 5 test library');

beforeEach(() => resetQueryCacheHub());
afterEach(() => resetQueryCacheHub());

it('carries cache events from the app to the agent and reports the capability', async () => {
  const store = new SessionStore();
  const project = imageProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const client = trackQueryClient(library.create(), {
    variable: 'queryClient',
    file: 'src/client.ts',
    line: 2,
    column: 10,
  });
  const stopObserving = library.observe(client, {
    queryKey: ['todos', { page: 1 }],
    staleTime: 60000,
    queryFn: slowValue(5, [1]),
  });
  const config: BkbConfig = {
    projectId: project.id,
    connection: { endpoint: store.endpoint, token: project.token },
    app: { id: 'query', name: 'Query test' },
  };
  const extras = plugin.extend ? plugin.extend({ config, native: {} as never }) : {};
  const logger = createLogger({ enabled: true, config, ...extras });
  try {
    await sleep(60);
    const cacheEvents = () =>
      store.snapshot().events.filter((event) => event.channel === QUERY_CACHE_CHANNEL);
    const payloads = () => cacheEvents().map((event) => cacheEventSchema.parse(event.payload));
    const rows = () =>
      payloads().flatMap((payload) => (payload.kind === 'row' ? [payload.row] : []));
    await expect.poll(() => rows().at(-1)?.status, { timeout: 5000 }).toBe('fresh');
    expect(rows().at(-1)).toMatchObject({
      key: "['todos', { page: 1 }]",
      clientId: 'queryClient',
      fetchCount: 1,
    });
    expect(
      payloads().some((payload) => payload.kind === 'query' && payload.phase === 'succeeded'),
    ).toBe(true);
    const target = store.snapshot().targets.find((candidate) => candidate.source === 'sdk');
    expect(target?.capabilities?.queryCache?.status).toBe('available');
    expect(target?.capabilities?.stateStores?.status).toBe('unavailable');
    const first = cacheEvents()[0];
    if (first) expect(captureLayer(first)).toBeUndefined();
  } finally {
    stopObserving();
    logger.disconnect();
    await close();
  }
});

it('drops a payload that is not a cache event', async () => {
  const store = new SessionStore();
  const project = imageProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const config: BkbConfig = {
    projectId: project.id,
    connection: { endpoint: store.endpoint, token: project.token },
    app: { id: 'query', name: 'Query test' },
  };
  const extras = plugin.extend ? plugin.extend({ config, native: {} as never }) : {};
  const logger = createLogger({ enabled: true, config, ...extras });
  try {
    logger.channel(QUERY_CACHE_CHANNEL).log('update', { kind: 'nope' });
    logger
      .channel(QUERY_CACHE_CHANNEL)
      .log('update', { kind: 'focus', clientId: 'c', timestamp: 1 });
    await expect
      .poll(() => store.snapshot().events.filter((e) => e.channel === QUERY_CACHE_CHANNEL).length, {
        timeout: 5000,
      })
      .toBe(1);
    await sleep(100);
    expect(store.snapshot().events.filter((e) => e.channel === QUERY_CACHE_CHANNEL)).toHaveLength(
      1,
    );
  } finally {
    logger.disconnect();
    await close();
  }
});
