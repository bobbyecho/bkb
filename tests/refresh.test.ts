import { expect, it, vi } from 'vitest';
import { WebSocketServer } from 'ws';
import { RefreshService } from '../packages/agent/src/refresh';
import { SessionStore } from '../packages/agent/src/store';
import { RuntimeReload } from '../packages/sdk/src/runtime-reload';
import {
  defaultNavigationPreferences,
  navigationPreferencesSchema,
} from '../packages/protocol/src';
import { refreshSelection } from '../apps/desktop/src/renderer/refresh-selection';
import { fixtureProject, fixtureTarget } from './project-harness';
import { decodeFrame } from '../packages/agent/src/frames';
function setup() {
  const store = new SessionStore();
  const project = fixtureProject();
  const target = fixtureTarget();
  store.projects.set(project.workspaceId, project);
  store.targets.set(target.id, target);
  return { store, project, target, service: new RefreshService(store) };
}
it('reloads exactly the authenticated SDK generation, rejects duplicates and stale targets', async () => {
  const { store, project, target, service } = setup();
  const reload = vi.fn();
  const runtime = new RuntimeReload(target.runtimeInstanceId, reload);
  store.reloadPeers.set(target.id, {
    target,
    project,
    send: (message) => {
      runtime.receive(message, (reply) => {
        store.reloadReplies.get(target.id)?.receive(reply);
        return true;
      });
    },
  });
  const request = {
    scope: 'runtime' as const,
    workspaceId: project.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
  };
  await service.refresh(request);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(store.reloadPeers.has(target.id)).toBe(false);
  expect(store.targets.get(target.id)?.capabilities?.refresh?.status).toBe('unavailable');
  await expect(service.refresh(request)).rejects.toThrow(/already/);
  await expect(
    new RefreshService(store).refresh({ ...request, runtimeInstanceId: 'stale' }),
  ).rejects.toThrow(/changed/);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(store.reloadReplies.size).toBe(0);
});
it('does not execute duplicate or wrong-generation SDK commands and contains callback errors', () => {
  const reload = vi.fn();
  const runtime = new RuntimeReload('runtime', reload);
  const send = vi.fn(() => true);
  const request = {
    type: 'runtime-reload',
    requestId: '12345678-1234-1234-1234-123456789abc',
    runtimeInstanceId: 'runtime',
  };
  runtime.receive(request, send);
  runtime.receive(request, send);
  runtime.receive({ ...request, runtimeInstanceId: 'other' }, send);
  expect(reload).toHaveBeenCalledTimes(1);
  const failed = new RuntimeReload('runtime', () => {
    throw new Error('Cannot reload');
  });
  failed.receive(request, send);
  expect(send).toHaveBeenLastCalledWith({
    type: 'runtime-reload-result',
    requestId: request.requestId,
    ok: false,
  });
});
it('broadcasts only to the selected registered Metro and rejects a removed workspace', async () => {
  const { store, project, service } = setup();
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (typeof address === 'string' || !address) throw new Error('No server address');
  const endpoint = 'http://127.0.0.1:' + address.port;
  project.metroEndpoints = [endpoint];
  let received = 0;
  server.on('connection', (socket) =>
    socket.on('message', (frame) => {
      expect(JSON.parse(decodeFrame(frame))).toEqual({ version: 2, method: 'reload' });
      received++;
      socket.send(JSON.stringify({ version: 2, method: 'reload' }));
    }),
  );
  try {
    await service.refresh({ scope: 'metro', workspaceId: project.workspaceId, endpoint });
    await expect.poll(() => received).toBe(1);
    await expect(
      service.refresh({
        scope: 'metro',
        workspaceId: project.workspaceId,
        endpoint: 'http://127.0.0.1:1',
      }),
    ).rejects.toThrow(/registered/);
    store.projects.delete(project.workspaceId);
    await expect(
      service.refresh({ scope: 'metro', workspaceId: project.workspaceId, endpoint }),
    ).rejects.toThrow(/unavailable/);
    expect(received).toBe(1);
  } finally {
    for (const client of server.clients) client.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
it('preserves platform defaults, rejects source conflicts and never broadens a runtime selection', () => {
  const defaults = defaultNavigationPreferences(true);
  expect(defaults.refreshShortcut).toMatchObject({ code: 'KeyR', meta: true, control: false });
  expect(defaultNavigationPreferences(false).refreshShortcut).toMatchObject({
    code: 'KeyR',
    control: true,
  });
  expect(
    navigationPreferencesSchema.safeParse({
      ...defaults,
      refreshShortcut: defaults.keyboardShortcut,
    }).success,
  ).toBe(false);
  const { store, project, target } = setup();
  project.metroEndpoints = ['http://127.0.0.1:8081'];
  expect(
    refreshSelection(store.snapshot(), project.workspaceId, target.id, 'http://127.0.0.1:8081')
      .request,
  ).toBeUndefined();
  expect(
    refreshSelection(store.snapshot(), project.workspaceId, 'all', 'http://127.0.0.1:8081').request
      ?.scope,
  ).toBe('metro');
  expect(
    refreshSelection(store.snapshot(), project.workspaceId, 'all', 'all').request,
  ).toBeUndefined();
});

it('disables Refresh while no app is connected', () => {
  const { store, project, target } = setup();
  project.metroEndpoints = ['http://127.0.0.1:8081'];
  store.targets.set(target.id, { ...target, status: 'disconnected' });
  const selection = refreshSelection(
    store.snapshot(),
    project.workspaceId,
    'all',
    'http://127.0.0.1:8081',
  );
  expect(selection.request).toBeUndefined();
  expect(selection.label).toContain('Connect');
});

it('invalidates an in-flight broadcast when endpoint registration is replaced', async () => {
  const { project, service } = setup();
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No server address');
  const endpoint = 'http://127.0.0.1:' + address.port;
  project.metroEndpoints = [endpoint];
  const messages = vi.fn();
  server.on('connection', (socket) => {
    project.metroEndpoints = [endpoint];
    socket.on('message', messages);
  });
  try {
    await expect(
      service.refresh({ scope: 'metro', workspaceId: project.workspaceId, endpoint }),
    ).rejects.toThrow(/registration changed/);
    expect(messages).not.toHaveBeenCalled();
  } finally {
    for (const client of server.clients) client.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
