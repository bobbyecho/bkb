import { afterEach, beforeEach, expect, it } from 'vitest';
import { createStore } from 'zustand5/vanilla';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import plugin from '../packages/plugins/zustand/src/index';
import { trackStore } from '../packages/plugins/zustand/src/track';
import { storeUpdateSchema } from '../packages/protocol/src/diagnostics/state-stores';
import { STATE_STORES_CHANNEL } from '../packages/protocol/src/plugin-channels';
import { captureLayer } from '../packages/protocol/src/capture-layer';
import { matchesEventScope } from '../packages/protocol/src/event-scope';
import type { BkbConfig } from '../packages/sdk/src/types';
import { fixtureProject } from './project-harness';
import { resetStateStoreHub } from './zustand-harness';

interface Cart {
  count: number;
  token: string;
  addItem: () => void;
  setToken: (token: string) => void;
}

const sleepFor = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  resetStateStoreHub();
});
afterEach(() => {
  resetStateStoreHub();
});

function cartStore() {
  return trackStore(
    createStore<Cart>()((set) => ({
      count: 0,
      token: 'a',
      addItem: () => set((state) => ({ count: state.count + 1 })),
      setToken: (token) => set({ token }),
    })),
    { variable: 'useCartStore', file: 'src/cart.ts', line: 3, column: 10 },
  );
}

it('carries store updates from the app to the agent, before and after the logger connects', async () => {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const cart = cartStore();
  cart.getState().addItem();
  const config: BkbConfig = {
    projectId: project.id,
    token: project.token,
    connection: { endpoint: store.endpoint },
    app: { id: 'zustand', name: 'Zustand test' },
  };
  const extras = plugin.extend ? plugin.extend({ config, native: {} as never }) : {};
  const logger = createLogger({ enabled: true, config, ...extras });
  try {
    cart.getState().setToken('b');
    const stateEvents = () =>
      store.snapshot().events.filter((event) => event.channel === STATE_STORES_CHANNEL);
    await expect.poll(() => stateEvents().length, { timeout: 5000 }).toBe(2);
    const [first, second] = stateEvents().map((event) => storeUpdateSchema.parse(event.payload));
    expect(first).toMatchObject({ store: 'cart', action: 'addItem' });
    expect(first?.changes).toMatchObject([{ path: 'count', kind: 'changed' }]);
    expect(second?.changes).toEqual([
      {
        path: 'token',
        kind: 'changed',
        before: { status: 'available', format: 'javascript-preview', text: '"a"' },
        after: { status: 'available', format: 'javascript-preview', text: '"b"' },
      },
    ]);
    const target = store.snapshot().targets.find((candidate) => candidate.source === 'sdk');
    expect(target?.capabilities?.stateStores?.status).toBe('available');
  } finally {
    logger.disconnect();
    await close();
  }
});

it('keeps the channel out of Console and drops payloads that are not store updates', async () => {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const cart = cartStore();
  const config: BkbConfig = {
    projectId: project.id,
    token: project.token,
    connection: { endpoint: store.endpoint },
    app: { id: 'zustand', name: 'Zustand test' },
  };
  const extras = plugin.extend ? plugin.extend({ config, native: {} as never }) : {};
  const logger = createLogger({ enabled: true, config, ...extras });
  try {
    logger.channel(STATE_STORES_CHANNEL).log('update', { nope: 1 });
    cart.getState().addItem();
    await expect
      .poll(
        () => store.snapshot().events.filter((e) => e.channel === STATE_STORES_CHANNEL).length,
        {
          timeout: 5000,
        },
      )
      .toBe(1);
    await sleepFor(100);
    const event = store.snapshot().events.find((e) => e.channel === STATE_STORES_CHANNEL);
    if (!event) throw new Error('No store update was stored');
    expect(storeUpdateSchema.safeParse(event.payload).success).toBe(true);
    expect(captureLayer(event)).toBeUndefined();
    const consoleScope = {
      workspaceId: event.workspaceId,
      targetId: 'all',
      deviceId: 'all',
      metroEndpoint: 'all',
      layer: 'console' as const,
    };
    expect(matchesEventScope(event, consoleScope)).toBe(false);
    expect(matchesEventScope(event, { ...consoleScope, channel: STATE_STORES_CHANNEL })).toBe(true);
  } finally {
    logger.disconnect();
    await close();
  }
});

it('stops reporting when the logger disconnects and starts a backlog again', async () => {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const cart = cartStore();
  const config: BkbConfig = {
    projectId: project.id,
    token: project.token,
    connection: { endpoint: store.endpoint },
    app: { id: 'zustand', name: 'Zustand test' },
  };
  const extras = plugin.extend ? plugin.extend({ config, native: {} as never }) : {};
  const logger = createLogger({ enabled: true, config, ...extras });
  try {
    cart.getState().addItem();
    await expect
      .poll(
        () => store.snapshot().events.filter((e) => e.channel === STATE_STORES_CHANNEL).length,
        {
          timeout: 5000,
        },
      )
      .toBe(1);
    logger.disconnect();
    cart.getState().addItem();
    await sleepFor(150);
    expect(store.snapshot().events.filter((e) => e.channel === STATE_STORES_CHANNEL)).toHaveLength(
      1,
    );
  } finally {
    logger.disconnect();
    await close();
  }
});

it('serves the current state of a store to the desktop through the socket', async () => {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const cart = cartStore();
  const config: BkbConfig = {
    projectId: project.id,
    token: project.token,
    connection: { endpoint: store.endpoint },
    app: { id: 'zustand', name: 'Zustand test' },
  };
  const extras = plugin.extend ? plugin.extend({ config, native: {} as never }) : {};
  const logger = createLogger({ enabled: true, config, ...extras });
  try {
    cart.getState().addItem();
    cart.getState().setToken('hunter2');
    await expect
      .poll(
        () =>
          store
            .snapshot()
            .targets.some((target) => target.capabilities?.stateStores?.status === 'available'),
        { timeout: 5000 },
      )
      .toBe(true);
    const target = store.snapshot().targets.find((candidate) => candidate.source === 'sdk');
    if (!target) throw new Error('The app has not connected');
    const reply = await store.pluginControl.request({
      capability: 'stateStores',
      workspaceId: target.workspaceId,
      targetId: target.id,
      runtimeInstanceId: target.runtimeInstanceId,
      command: { operation: 'read-state', storeId: 'cart' },
    });
    expect(reply).toMatchObject({ capability: 'stateStores', result: { outcome: 'data' } });
    const text = JSON.stringify(reply);
    expect(text).toContain('"count":1');
    expect(text).toContain('hunter2');
    expect(text).not.toContain('addItem');
  } finally {
    logger.disconnect();
    await close();
  }
});

it('tells the agent how many updates the app threw away before sending, plugin by plugin', async () => {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const cart = cartStore();
  // Made before the logger exists: the plugin keeps the newest 200 and counts the rest.
  for (let index = 0; index < 300; index++) cart.setState({ count: index } as never);
  const config: BkbConfig = {
    projectId: project.id,
    token: project.token,
    connection: { endpoint: store.endpoint },
    app: { id: 'zustand', name: 'Zustand test' },
  };
  const extras = plugin.extend ? plugin.extend({ config, native: {} as never }) : {};
  const logger = createLogger({ enabled: true, config, ...extras });
  try {
    // Made faster than the connection can take them: the app's send queue holds 200.
    for (let index = 0; index < 1000; index++) cart.setState({ count: 1000 + index } as never);
    const reported = () => store.snapshot().clientDrops?.[0];
    await expect
      .poll(() => reported()?.plugins?.stateStores ?? 0, { timeout: 5000 })
      .toBeGreaterThan(900);
    expect(reported()?.total).toBeGreaterThanOrEqual(reported()?.plugins?.stateStores ?? 0);
    expect(reported()?.runtimeInstanceId).toBe(
      store.snapshot().targets.find((target) => target.source === 'sdk')?.runtimeInstanceId,
    );
    expect(
      store.snapshot().events.filter((event) => event.channel === STATE_STORES_CHANNEL).length,
    ).toBeLessThanOrEqual(300);
  } finally {
    logger.disconnect();
    await close();
  }
});
