import { afterEach, expect, it } from 'vitest';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { SessionStore } from '../packages/agent/src/store';
import { LanPairing, privateAddress } from '../packages/agent/src/lan-pairing';
import { startLocalListener } from '../packages/agent/src/local-listener';
import { createLogger } from '../packages/sdk/src';
import type { Project } from '../packages/protocol/src/models';
import { fixtureProject } from './project-harness';
const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});
function setup(lifetime = 60000) {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const lan = new LanPairing(store, () => [{ name: 'test-only', address: '127.0.0.1' }], lifetime);
  cleanup.push(() => lan.close());
  return { store, project, lan };
}
async function client(
  endpoint: string,
  projectId: string,
  token: string,
  appId = 'com.example.app',
) {
  const socket = new WebSocket(endpoint);
  socket.on('error', () => undefined);
  cleanup.push(() => socket.terminate());
  await once(socket, 'open');
  socket.send(
    JSON.stringify({
      type: 'hello',
      protocolVersion: 1,
      projectId,
      token,
      runtimeInstanceId: 'runtime',
      app: { id: appId, name: 'App' },
    }),
  );
  return socket;
}
it('issues separate workspace/app-scoped LAN credentials, rejects local tokens and revokes live sockets', async () => {
  const { store, project, lan } = setup();
  await lan.action({
    operation: 'start',
    workspaceId: project.workspaceId,
    appId: 'com.example.app',
    address: '127.0.0.1',
  });
  const session = store.lanPairings[0];
  if (!session) throw new Error('No LAN session');
  expect(session.setup.token).not.toBe(project.token);
  const denied = await client(session.endpoint, project.id, project.token);
  expect((await once(denied, 'close'))[0]).toBe(1008);
  const wrongApp = await client(session.endpoint, project.id, session.setup.token, 'com.other.app');
  expect((await once(wrongApp, 'close'))[0]).toBe(1008);
  const accepted = await client(session.endpoint, project.id, session.setup.token);
  await once(accepted, 'message');
  expect(store.targets.size).toBe(1);
  const closed = once(accepted, 'close');
  await lan.action({ operation: 'stop', workspaceId: project.workspaceId });
  expect((await closed)[0]).toBe(1008);
  expect(store.lanPairings).toEqual([]);
});
it('expires sessions and limits address selection to private IPv4 networks', async () => {
  const { store, project, lan } = setup(120);
  await lan.action({
    operation: 'start',
    workspaceId: project.workspaceId,
    appId: 'com.example.app',
    address: '127.0.0.1',
  });
  await expect.poll(() => store.lanPairings.length).toBe(0);
  expect(privateAddress('192.168.1.20')).toBe(true);
  expect(privateAddress('172.16.0.2')).toBe(true);
  expect(privateAddress('8.8.8.8')).toBe(false);
  expect(privateAddress('127.0.0.1')).toBe(false);
  expect(privateAddress('172.33.0.2')).toBe(false);
});
it('preserves the loopback endpoint over restart and reconnects with a new socket generation', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'bkb-listener-'));
  cleanup.push(() => rm(directory, { recursive: true, force: true }));
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  let close = await startLocalListener(store, directory, 0);
  cleanup.push(() => close());
  const endpoint = store.endpoint;
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint },
      app: { id: 'com.example.app' },
    },
  });
  cleanup.push(() => logger.disconnect());
  await expect.poll(() => store.targets.size).toBe(1);
  const before = [...store.targets.values()][0];
  await close();
  close = await startLocalListener(store, directory, 0);
  expect(store.endpoint).toBe(endpoint);
  await expect
    .poll(() => [...store.targets.values()][0]?.connectionGeneration, { timeout: 4000 })
    .not.toBe(before?.connectionGeneration);
  expect([...store.targets.values()][0]?.runtimeInstanceId).toBe(before?.runtimeInstanceId);
  logger.log('reconnected');
  await expect.poll(() => store.snapshot().events.length).toBe(1);
});

it('revokes a session when its selected interface disappears', async () => {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  let interfaces = [{ name: 'test-only', address: '127.0.0.1' }];
  const lan = new LanPairing(store, () => interfaces);
  try {
    await lan.action({
      operation: 'start',
      workspaceId: project.workspaceId,
      appId: 'com.example.app',
      address: '127.0.0.1',
    });
    interfaces = [];
    lan.refreshInterfaces();
    expect(store.lanPairings).toHaveLength(0);
    expect(store.lanInterfaces).toHaveLength(0);
  } finally {
    await lan.close();
  }
});

it('keeps one runtime owner across local and LAN listeners and rejects declared Expo Go', async () => {
  const { store, project, lan } = setup();
  const directory = await mkdtemp(join(tmpdir(), 'bkb-owner-'));
  cleanup.push(() => rm(directory, { recursive: true, force: true }));
  const close = await startLocalListener(store, directory, 0);
  cleanup.push(close);
  const original = await client(store.endpoint, project.id, project.token);
  await once(original, 'message');
  const before = [...store.targets.values()][0]?.connectionGeneration;
  await lan.action({
    operation: 'start',
    workspaceId: project.workspaceId,
    appId: 'com.example.app',
    address: '127.0.0.1',
  });
  const session = store.lanPairings[0];
  if (!session) throw new Error('No LAN session');
  const replaced = once(original, 'close');
  const replacement = await client(session.endpoint, project.id, session.setup.token);
  await once(replacement, 'message');
  expect((await replaced)[0]).toBe(1008);
  expect(store.sdkOwners.size).toBe(1);
  expect([...store.targets.values()][0]?.connectionGeneration).not.toBe(before);
  const go = new WebSocket(session.endpoint);
  cleanup.push(() => go.terminate());
  await once(go, 'open');
  go.send(
    JSON.stringify({
      type: 'hello',
      protocolVersion: 1,
      projectId: project.id,
      token: session.setup.token,
      runtimeInstanceId: 'expo-go',
      app: { id: 'com.example.app', name: 'Go' },
      runtimeMetadata: { workflow: 'expo-go' },
    }),
  );
  expect((await once(go, 'close'))[0]).toBe(1008);
  expect(store.targets.size).toBe(1);
});
async function helloWith(endpoint: string, project: Project, token: string, extra: object) {
  const socket = new WebSocket(endpoint);
  socket.on('error', () => undefined);
  cleanup.push(() => socket.terminate());
  await once(socket, 'open');
  socket.send(
    JSON.stringify({
      type: 'hello',
      protocolVersion: 1,
      projectId: project.id,
      token,
      runtimeInstanceId: 'origin',
      app: { id: 'com.example.app', name: 'App' },
      ...extra,
    }),
  );
  return socket;
}
it('keeps the bundle origin an app reports and rejects one that is not scheme://host:port', async () => {
  const { store, project, lan } = setup();
  await lan.action({
    operation: 'start',
    workspaceId: project.workspaceId,
    appId: 'com.example.app',
    address: '127.0.0.1',
  });
  const session = store.lanPairings[0];
  if (!session) throw new Error('No LAN session');
  const bad = await helloWith(session.endpoint, project, session.setup.token, {
    bundleOrigin: 'http://localhost:8081/index.bundle?dev=true',
  });
  expect((await once(bad, 'close'))[0]).toBe(1008);
  expect(store.targets.size).toBe(0);
  const good = await helloWith(session.endpoint, project, session.setup.token, {
    bundleOrigin: 'http://localhost:8081',
  });
  await once(good, 'message');
  expect([...store.targets.values()][0]?.bundleOrigin).toBe('http://localhost:8081');
});
