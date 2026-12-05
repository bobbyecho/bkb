import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { parseJsonFrame } from '../packages/protocol/src';
import type { Device, Project } from '../packages/protocol/src';
import { NativeService } from '../packages/agent/src/native/service';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { SessionStore } from '../packages/agent/src/store';
import { decodeFrame } from '../packages/agent/src/frames';
import { fixtureProject } from './project-harness';
export function deviceDriver() {
  const births = new Map<string, number>();
  const streams = new Map<string, Set<(line: string) => void>>();
  const emit = (id: string, message: string): void => {
    for (const receive of streams.get(id) ?? []) receive('1700000000.1 42 42 I Test: ' + message);
  };
  const platform = {
    inspect: (device: Device, appId: string) =>
      Promise.resolve({
        id: randomUUID(),
        deviceId: device.id,
        platform: device.platform,
        appId,
        pid: 42,
        identity: 'boot:uid:' + (births.get(device.id) ?? 0),
        verifiedAt: Date.now(),
      }),
    valid: (binding: { deviceId: string; identity: string }) =>
      Promise.resolve(binding.identity === 'boot:uid:' + (births.get(binding.deviceId) ?? 0)),
    stream: (binding: { deviceId: string }, receive: (line: string) => void) => {
      const listeners = streams.get(binding.deviceId) ?? new Set<(line: string) => void>();
      streams.set(binding.deviceId, listeners);
      listeners.add(receive);
      return () => {
        listeners.delete(receive);
      };
    },
  };
  return { platform, emit, births };
}
export async function routingHarness() {
  const store = new SessionStore();
  const projects = ['left', 'right'].map((id) => ({
    ...fixtureProject(id),
    name: 'Same application',
  }));
  for (const project of projects) store.projects.set(project.workspaceId, project);
  store.devices = ['left', 'right'].map((id) => ({
    id: 'android:' + id,
    name: 'Same device name',
    platform: 'android',
    kind: 'emulator',
    status: 'connected',
  }));
  const driver = deviceDriver();
  const native = new NativeService(store, driver.platform);
  const close = await startSdkServer(store);
  const sockets: WebSocket[] = [];
  const pair = async (project: Project) => {
    const client = await pairClient(store.endpoint, project, (message) =>
      driver.emit('android:' + project.workspaceId, message),
    );
    sockets.push(client.socket);
    return {
      ...client,
      targetId: project.workspaceId + ':same-runtime',
      project,
      action: {
        workspaceId: project.workspaceId,
        targetId: project.workspaceId + ':same-runtime',
        deviceId: 'android:' + project.workspaceId,
      },
    };
  };
  return {
    store,
    projects,
    native,
    driver,
    pair,
    close: async () => {
      native.close();
      for (const socket of sockets) socket.terminate();
      await close();
    },
  };
}
async function pairClient(endpoint: string, project: Project, emit: (message: string) => void) {
  const socket = new WebSocket(endpoint);
  socket.on('error', () => undefined);
  let reloads = 0;
  socket.on('message', (frame) => {
    const message = parseJsonFrame(decodeFrame(frame));
    if (!message || typeof message !== 'object' || !('type' in message)) return;
    if (message.type === 'native-binding-challenge' && 'nonce' in message)
      emit('BKB_BINDING_V1:' + String(message.nonce));
    if (message.type === 'runtime-reload' && 'requestId' in message) {
      reloads++;
      socket.send(
        JSON.stringify({ type: 'runtime-reload-result', requestId: message.requestId, ok: true }),
      );
    }
  });
  await once(socket, 'open');
  const ready = once(socket, 'message');
  socket.send(
    JSON.stringify({
      type: 'hello',
      protocolVersion: 1,
      projectId: project.id,
      token: project.token,
      runtimeInstanceId: 'same-runtime',
      app: { id: 'com.example.shared', name: 'Same application' },
      nativeBinding: 'rn-native-log-v1',
      runtimeReload: 'sdk-reload-v1',
    }),
  );
  await ready;
  return {
    socket,
    reloads: () => reloads,
    log: (sequence: number, name: string): void => {
      socket.send(
        JSON.stringify({
          type: 'events',
          events: [
            {
              eventId: String(sequence),
              sequence,
              timestamp: Date.now(),
              channel: 'test',
              name,
              kind: 'log',
              level: 'info',
              payload: null,
              tags: {},
              workspaceId: 'forged-owner',
              projectId: 'forged-project',
              deviceId: 'forged-device',
            },
          ],
        }),
      );
    },
  };
}
