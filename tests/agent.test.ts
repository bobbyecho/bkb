import { afterEach, expect, it } from 'vitest';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { SessionStore } from '../packages/agent/src/store';
import type { Project } from '../packages/protocol/src/index';
import { createLogger } from '../packages/sdk/src/index';
import type { Logger } from '../packages/sdk/src/types';

const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

function project(workspaceId: string): Project {
  return {
    id: 'shared-project-id',
    workspaceId,
    name: workspaceId,
    root: `/fixtures/${workspaceId}`,
    framework: 'react-native',
    reactNativeVersion: '0.62.3',
    token: workspaceId.repeat(32),
    metroEndpoints: [],
  };
}

async function pair(store: SessionStore, workspace: Project, runtime: string): Promise<WebSocket> {
  const socket = new WebSocket(store.endpoint);
  cleanup.push(() => socket.close());
  await once(socket, 'open');
  const ready = once(socket, 'message');
  socket.send(
    JSON.stringify({
      type: 'hello',
      protocolVersion: 1,
      projectId: workspace.id,
      token: workspace.token,
      runtimeInstanceId: runtime,
      app: { id: 'app.test', name: 'App' },
    }),
  );
  await ready;
  return socket;
}

function reconnectEvent() {
  return {
    eventId: 'after-reconnect',
    sequence: 0,
    timestamp: Date.now(),
    channel: 'custom',
    name: 'connected',
    kind: 'log',
    level: 'info',
    payload: null,
    tags: {},
  };
}

it('replaces a duplicate runtime socket without letting its close disconnect the new owner', async () => {
  const store = new SessionStore();
  const workspace = project('retry');
  store.projects.set(workspace.workspaceId, workspace);
  cleanup.push(await startSdkServer(store));
  const first = await pair(store, workspace, 'same-runtime');
  const closed = once(first, 'close');
  const replacement = await pair(store, workspace, 'same-runtime');
  expect((await closed)[0]).toBe(1008);
  expect(store.snapshot().targets).toHaveLength(1);
  expect(store.snapshot().targets[0]?.status).toBe('connected');
  replacement.send(JSON.stringify({ type: 'events', events: [reconnectEvent()] }));
  await expect.poll(() => store.snapshot().events.length).toBe(1);
  expect(store.snapshot().events[0]?.runtimeInstanceId).toBe('same-runtime');
  expect(store.snapshot().events[0]?.workspaceId).toBe(workspace.workspaceId);
  expect(store.snapshot().targets[0]?.deviceId).toBeUndefined();
  expect(store.snapshot().targets[0]?.metroEndpoint).toBeUndefined();
});

it('rejects an old socket when the workspace is removed and registered again with the same ID', async () => {
  const store = new SessionStore();
  const workspace = project('replaced');
  store.projects.set(workspace.workspaceId, workspace);
  cleanup.push(await startSdkServer(store));
  const first = await pair(store, workspace, 'old-runtime');
  store.removeProject(workspace.workspaceId);
  store.projects.set(workspace.workspaceId, { ...workspace, token: 'new-private-token' });
  const closed = once(first, 'close');
  first.send(JSON.stringify({ type: 'events', events: [reconnectEvent()] }));
  expect((await closed)[0]).toBe(1008);
  expect(store.snapshot().events).toEqual([]);
  expect(store.snapshot().targets).toEqual([]);
});

it('authenticates same-project worktrees by their distinct pairing tokens', async () => {
  const store = new SessionStore();
  const first = project('first');
  const second = project('second');
  store.projects.set(first.workspaceId, first);
  store.projects.set(second.workspaceId, second);
  cleanup.push(await startSdkServer(store));
  const one = await pair(store, first, 'runtime');
  const two = await pair(store, second, 'runtime');
  const event = {
    eventId: 'event',
    sequence: 0,
    timestamp: Date.now(),
    channel: 'custom',
    name: 'operation',
    kind: 'log',
    level: 'info',
    payload: null,
    tags: {},
  };
  one.send(JSON.stringify({ type: 'events', events: [event] }));
  two.send(JSON.stringify({ type: 'events', events: [{ ...event, eventId: 'second-event' }] }));
  await expect.poll(() => store.snapshot().events.length).toBe(2);
  expect(new Set(store.snapshot().events.map((row) => row.workspaceId))).toEqual(
    new Set(['first', 'second']),
  );
  expect(new Set(store.snapshot().events.map((row) => row.targetId)).size).toBe(2);
});

it('rejects invalid credentials without registering a target', async () => {
  const store = new SessionStore();
  const workspace = project('test');
  store.projects.set(workspace.workspaceId, workspace);
  cleanup.push(await startSdkServer(store));
  const socket = new WebSocket(store.endpoint);
  cleanup.push(() => socket.close());
  await once(socket, 'open');
  const closed = new Promise<number>((resolve) => socket.once('close', (code) => resolve(code)));
  socket.send(
    JSON.stringify({
      type: 'hello',
      protocolVersion: 1,
      projectId: workspace.id,
      token: 'incorrect-token-value',
      runtimeInstanceId: 'runtime',
      app: { id: 'app', name: 'App' },
    }),
  );
  const code = await closed;
  expect(code).toBe(1008);
  expect(store.targets.size).toBe(0);
});

it('delivers real SDK events and settles a span once', async () => {
  const store = new SessionStore();
  const workspace = project('test');
  store.projects.set(workspace.workspaceId, workspace);
  cleanup.push(await startSdkServer(store));
  const logger: Logger = createLogger({
    enabled: true,
    config: {
      projectId: workspace.id,
      token: workspace.token,
      connection: { endpoint: store.endpoint },
      app: { id: 'app.test' },
    },
  });
  cleanup.push(() => logger.disconnect());
  logger.channel('sqlite').log('query', { statement: 'SELECT 1', token: 'secret' });
  const span = logger.startSpan('load');
  span.end({ count: 1 });
  span.fail(new Error('late'));
  await expect.poll(() => store.snapshot().events.length).toBe(3);
  const rows = store.snapshot().events;
  expect(rows.filter((row) => row.kind === 'span-end')).toHaveLength(1);
  expect(rows[0]?.payload).toEqual({ statement: 'SELECT 1', token: '[redacted]' });
  expect(rows.every((row) => row.workspaceId === workspace.workspaceId)).toBe(true);
});
