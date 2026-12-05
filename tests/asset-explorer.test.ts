import { expect, it } from 'vitest';
import assert from 'node:assert/strict';
import { assetGraphServer, graphAsset } from './asset-explorer-harness';
import { fixtureProject, fixtureTarget } from './project-harness';
import { SessionStore } from '../packages/agent/src/store';
import { metroInventoryUrl } from '../packages/agent/src/assets/explorer-metro';

it('collects only an owned entry/platform graph and pages an immutable generation', async () => {
  const graph = await assetGraphServer(
    Array.from({ length: 55 }, (_, index) => graphAsset('logo-' + index)),
  );
  try {
    graph.collect();
    await expect.poll(() => graph.state()[0]?.status).toBe('ready');
    expect(graph.urls).toEqual(['/index.assets?platform=android&dev=true&minify=false&lazy=false']);
    const inventory = graph.state()[0];
    assert(inventory);
    const query = {
      operation: 'page' as const,
      workspaceId: graph.project.workspaceId,
      inventoryId: inventory.id,
      generation: inventory.generation,
      offset: 0,
    };
    const first = graph.store.assetExplorer.request(query).page;
    assert(first);
    expect(first.entries).toHaveLength(50);
    expect(first.nextOffset).toBe(50);
    expect(first.entries[0]).toMatchObject({
      kind: 'image',
      byteBasis: 'unavailable',
      observation: 'graph-member',
      variants: [
        { scale: 1, pathHint: '/project/logo-0.png' },
        { scale: 2, pathHint: '/project/logo-0@2x.png' },
      ],
    });
    expect(graph.store.assetExplorer.request({ ...query, offset: 50 }).page?.entries).toHaveLength(
      5,
    );
    expect(() => graph.store.assetExplorer.request({ ...query, generation: 'stale' })).toThrow(
      'generation',
    );
    const other = fixtureProject('other');
    graph.store.projects.set(other.workspaceId, other);
    expect(() =>
      graph.store.assetExplorer.request({ ...query, workspaceId: other.workspaceId }),
    ).toThrow('unavailable');
    expect(() =>
      graph.store.assetExplorer.request({
        operation: 'collect',
        workspaceId: other.workspaceId,
        endpoint: graph.endpoint,
        entry: 'index',
        platform: 'ios',
      }),
    ).toThrow('another workspace');
  } finally {
    await graph.close();
  }
});

it('rejects URL traversal, remote origins, malformed variants and oversized inventories', async () => {
  for (const entry of ['../secret', '/index', 'a//b', 'index?secret=true', 'a/./b', 'a%2fb'])
    expect(() => metroInventoryUrl('http://127.0.0.1:8081', entry, 'android')).toThrow();
  expect(() => metroInventoryUrl('https://example.com', 'index', 'ios')).toThrow('loopback');
  for (const body of [
    [{ ...graphAsset(), scales: [1] }],
    [graphAsset(), graphAsset()],
    'x'.repeat(1024 * 1024),
  ]) {
    const graph = await assetGraphServer(body);
    try {
      graph.collect();
      await expect.poll(() => graph.state()[0]?.status).toBe('error');
      expect(graph.state()[0]?.entryCount).toBe(0);
    } finally {
      await graph.close();
    }
  }
});

it('cancels in-flight graphs and rejects late replies after removal and replacement', async () => {
  const graph = await assetGraphServer(undefined, true);
  try {
    graph.collect();
    await expect.poll(() => graph.urls.length).toBe(1);
    const inventory = graph.state()[0];
    assert(inventory);
    graph.store.assetExplorer.request({
      operation: 'cancel',
      workspaceId: graph.project.workspaceId,
      inventoryId: inventory.id,
    });
    graph.release();
    await expect.poll(() => graph.state()[0]?.status).toBe('cancelled');
    await expect
      .poll(() => {
        try {
          graph.collect();
          return true;
        } catch {
          return false;
        }
      })
      .toBe(true);
    await expect.poll(() => graph.urls.length).toBe(2);
    graph.store.removeProject(graph.project.workspaceId);
    graph.store.projects.set(graph.project.workspaceId, {
      ...graph.project,
      token: 'replacement-token',
    });
    graph.release();
    expect(graph.state()).toEqual([]);
  } finally {
    await graph.close();
  }
});

it('keeps explicit runtime registration distinct and invalidates pages on updates and reloads', () => {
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
    entries: [{ id: 'logo', name: 'logo', type: 'png', scales: [1] }],
  };
  store.assetExplorer.receive(target, message);
  const summary = store.assetExplorer.request({
    operation: 'state',
    workspaceId: project.workspaceId,
  }).inventories[0];
  assert(summary);
  const query = {
    operation: 'page' as const,
    workspaceId: project.workspaceId,
    inventoryId: summary.id,
    generation: summary.generation,
    offset: 0,
  };
  expect(summary.coverage).toBe('app-registered-subset');
  expect(store.assetExplorer.request(query).page?.entries[0]?.observation).toBe(
    'registered-not-visibility',
  );
  expect(() => store.assetExplorer.receive(target, message)).toThrow('sequence');
  store.assetExplorer.receive(target, { ...message, sequence: 1 });
  expect(() => store.assetExplorer.request(query)).toThrow('generation');
  store.targets.set(target.id, { ...target, runtimeInstanceId: 'new-runtime' });
  expect(() => store.assetExplorer.receive(target, { ...message, sequence: 2 })).toThrow('stale');
  expect(
    store.assetExplorer.request({ operation: 'state', workspaceId: project.workspaceId })
      .inventories[0]?.status,
  ).toBe('disconnected');
  store.assetExplorer.close();
});

it('bounds concurrent graph work and cancels reads when the endpoint is forgotten', async () => {
  const graph = await assetGraphServer(undefined, true);
  try {
    graph.collect();
    const query = {
      operation: 'collect' as const,
      workspaceId: graph.project.workspaceId,
      endpoint: graph.endpoint,
      entry: 'other.js',
      platform: 'android' as const,
    };
    graph.store.assetExplorer.request(query);
    expect(() => graph.store.assetExplorer.request({ ...query, entry: 'third.js' })).toThrow(
      'already running',
    );
    await expect.poll(() => graph.urls.length).toBe(2);
    graph.store.assetExplorer.removeMetro(graph.project.workspaceId, graph.endpoint);
    graph.project.metroEndpoints = [];
    graph.release();
    expect(
      graph
        .state()
        .every((inventory) => inventory.status === 'disconnected' && inventory.entryCount === 0),
    ).toBe(true);
  } finally {
    await graph.close();
  }
});

it('rejects redirects without following an alternate route', async () => {
  const graph = await assetGraphServer(undefined, false, true);
  try {
    graph.collect();
    await expect.poll(() => graph.state()[0]?.status).toBe('error');
    expect(graph.urls).toHaveLength(1);
  } finally {
    await graph.close();
  }
});

it('evicts old runtime inventories at the session bound without reusing their identity', () => {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  for (let index = 0; index < 20; index++) {
    const target = fixtureTarget(project.workspaceId, 'runtime-' + index);
    store.targets.set(target.id, target);
    store.assetExplorer.register(target, 'registry-' + index);
  }
  const inventories = store.assetExplorer.request({
    operation: 'state',
    workspaceId: project.workspaceId,
  }).inventories;
  expect(inventories).toHaveLength(16);
  expect(inventories[0]).toMatchObject({ registryId: 'registry-4' });
  expect(new Set(inventories.map((inventory) => inventory.generation)).size).toBe(16);
  store.assetExplorer.close();
});
