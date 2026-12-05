import { afterEach, beforeEach, expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import queryPlugin from '../packages/plugins/react-query/src/index';
import zustandPlugin from '../packages/plugins/zustand/src/index';
import { trackQueryClient } from '../packages/plugins/react-query/src/track';
import { cacheEventSchema } from '../packages/protocol/src/diagnostics/query-cache';
import { QUERY_CACHE_CHANNEL } from '../packages/protocol/src/plugin-channels';
import type { BkbPlugin } from '../packages/sdk/src/register';
import type { BkbConfig } from '../packages/sdk/src/types';
import { fixtureProject } from './project-harness';
import { libraryNamed, resetQueryCacheHub, sleep } from './react-query-harness';
import { resetStateStoreHub } from './zustand-harness';

const library = libraryNamed('query-core 5');

beforeEach(() => {
  resetQueryCacheHub();
  resetStateStoreHub();
});
afterEach(() => {
  resetQueryCacheHub();
  resetStateStoreHub();
});

// An app with a tracked React Query client, connected to a real agent over a real socket.
async function connectApp(plugin: BkbPlugin) {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  let fetches = 0;
  const client = trackQueryClient(library.create(), {
    variable: 'queryClient',
    file: 'src/client.ts',
    line: 2,
    column: 1,
  });
  const stopObserving = library.observe(client, {
    queryKey: ['user'],
    staleTime: 60000,
    queryFn: () => {
      fetches += 1;
      return Promise.resolve({ name: 'Ada', password: 'hunter2' });
    },
  });
  const config: BkbConfig = {
    projectId: project.id,
    token: project.token,
    connection: { endpoint: store.endpoint },
    app: { id: 'control', name: 'Control test' },
  };
  const extras = plugin.extend ? plugin.extend({ config, native: {} as never }) : {};
  const logger = createLogger({ enabled: true, config, ...extras });
  const rows = () =>
    store
      .snapshot()
      .events.filter((event) => event.channel === QUERY_CACHE_CHANNEL)
      .map((event) => cacheEventSchema.parse(event.payload))
      .flatMap((payload) => (payload.kind === 'row' ? [payload.row] : []));
  const runtime = () => {
    const target = store.snapshot().targets.find((candidate) => candidate.source === 'sdk');
    if (!target) throw new Error('The app has not connected');
    return {
      capability: 'queryCache' as const,
      workspaceId: target.workspaceId,
      targetId: target.id,
      runtimeInstanceId: target.runtimeInstanceId,
    };
  };
  return {
    store,
    rows,
    runtime,
    fetches: () => fetches,
    stop: async () => {
      stopObserving();
      logger.disconnect();
      await close();
    },
  };
}

it('serves read-data, refetch and invalidate from the desktop side through the socket', async () => {
  const app = await connectApp(queryPlugin);
  try {
    await expect.poll(() => app.rows().at(-1)?.status, { timeout: 5000 }).toBe('fresh');
    const queryId = app.rows().at(-1)?.queryId ?? '';
    const ask = (operation: string) =>
      app.store.pluginControl.request({
        ...app.runtime(),
        command: { operation, clientId: 'queryClient', queryId },
      });
    const data = await ask('read-data');
    expect(data).toMatchObject({ capability: 'queryCache', result: { outcome: 'data' } });
    const text = JSON.stringify(data);
    expect(text).toContain('Ada');
    expect(text).toContain('hunter2');
    expect(await ask('refetch')).toMatchObject({ result: { outcome: 'done', fetchStarted: true } });
    await expect.poll(() => app.fetches(), { timeout: 5000 }).toBe(2);
    expect(await ask('invalidate')).toMatchObject({
      result: { outcome: 'done', fetchStarted: true },
    });
    await expect.poll(() => app.fetches(), { timeout: 5000 }).toBe(3);
    await sleep(100);
    const events = app.store
      .snapshot()
      .events.filter((event) => event.channel === QUERY_CACHE_CHANNEL)
      .map((event) => cacheEventSchema.parse(event.payload));
    expect(
      events
        .filter((event) => event.kind === 'request')
        .map((event) => (event.kind === 'request' ? event.action : '')),
    ).toEqual(['refetch', 'invalidate']);
  } finally {
    await app.stop();
  }
});

it('refuses what the app refuses and rejects what does not name the current runtime', async () => {
  const app = await connectApp(queryPlugin);
  try {
    await expect.poll(() => app.rows().at(-1)?.status, { timeout: 5000 }).toBe('fresh');
    const command = { operation: 'refetch', clientId: 'queryClient', queryId: 'missing' };
    expect(await app.store.pluginControl.request({ ...app.runtime(), command })).toMatchObject({
      result: { outcome: 'refused', reason: 'The query no longer exists.' },
    });
    await expect(
      app.store.pluginControl.request({ ...app.runtime(), runtimeInstanceId: 'old', command }),
    ).rejects.toThrow('current exact runtime');
  } finally {
    await app.stop();
  }
});

it('rejects a request for a plugin the app did not register', async () => {
  const app = await connectApp(zustandPlugin);
  try {
    await expect.poll(() => app.store.snapshot().targets.length, { timeout: 5000 }).toBe(1);
    const command = { operation: 'read-data', clientId: 'queryClient', queryId: 'q' };
    await expect(app.store.pluginControl.request({ ...app.runtime(), command })).rejects.toThrow(
      'not active in this app',
    );
  } finally {
    await app.stop();
  }
});
