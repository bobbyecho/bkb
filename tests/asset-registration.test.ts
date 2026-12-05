import { expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createAssetRegistry } from '../packages/sdk/src/assets';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { SessionStore } from '../packages/agent/src/store';
import { fixtureProject, fixtureTarget } from './project-harness';

it('delivers optional runtime assets through authenticated SDK pairing without console events', async () => {
  vi.stubGlobal('WebSocket', WebSocket);
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const client = createAssetRegistry({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: store.endpoint },
      app: { id: 'assets-app' },
    },
  });
  const state = () =>
    store.assetExplorer.request({ operation: 'state', workspaceId: project.workspaceId })
      .inventories;
  try {
    await expect.poll(() => client.getConnectionState()).toBe('connected');
    const asset = { id: 'logo', name: 'logo', type: 'png', scales: [1, 2], width: 24, height: 24 };
    expect(client.register([asset])).toBe(true);
    expect(client.register([asset])).toBe(false);
    await expect.poll(() => state()[0]?.entryCount).toBe(1);
    await expect.poll(() => client.register([{ ...asset, id: 'other' }])).toBe(true);
    await expect.poll(() => state()[0]?.entryCount).toBe(2);
    expect(store.snapshot().events).toEqual([]);
    expect(client.register([{ ...asset, scales: [Infinity] }])).toBe(false);
    client.disconnect();
    await expect.poll(() => state()[0]?.status).toBe('disconnected');
  } finally {
    client.disconnect();
    await close();
    store.assetExplorer.close();
    vi.unstubAllGlobals();
  }
});

it('does not access assets or a transport when the registry is disabled', () => {
  const connect = vi.fn();
  vi.stubGlobal('WebSocket', connect);
  try {
    const client = createAssetRegistry({
      enabled: false,
      config: { projectId: '', token: '', connection: { endpoint: '' }, app: { id: '' } },
    });
    const assets = new Proxy([], {
      get() {
        throw new Error('Disabled registration read input.');
      },
    });
    expect(client.register(assets)).toBe(false);
    expect(client.getConnectionState()).toBe('disabled');
    expect(connect).not.toHaveBeenCalled();
    client.disconnect();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('rejects registry spoofing and fails visibly instead of silently truncating capacity', () => {
  const store = new SessionStore();
  const project = fixtureProject();
  const target = fixtureTarget();
  store.projects.set(project.workspaceId, project);
  store.targets.set(target.id, target);
  store.assetExplorer.register(target, 'registry');
  const message = {
    type: 'asset-register',
    version: 1,
    registryId: 'registry',
    sequence: 0,
    entries: [{ id: 'asset', name: 'asset', type: 'png', scales: [1] }],
  };
  expect(() => store.assetExplorer.receive(target, { ...message, registryId: 'wrong' })).toThrow(
    'stale',
  );
  for (let sequence = 0; sequence < 50; sequence++) {
    store.assetExplorer.receive(target, {
      ...message,
      sequence,
      entries: Array.from({ length: 20 }, (_, index) => ({
        ...message.entries[0],
        id: String(sequence * 20 + index),
      })),
    });
  }
  expect(() => store.assetExplorer.receive(target, { ...message, sequence: 50 })).toThrow('quota');
  const summary = store.assetExplorer.request({
    operation: 'state',
    workspaceId: project.workspaceId,
  }).inventories[0];
  expect(summary).toMatchObject({ status: 'error', entryCount: 1000 });
  store.assetExplorer.close();
});
