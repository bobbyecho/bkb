import { expect, it } from 'vitest';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { SessionStore } from '../packages/agent/src/store';

it('accepts the default HTTP origin sent by RN Android while still requiring pairing', async () => {
  const store = new SessionStore();
  store.projects.set('workspace', {
    id: 'project',
    workspaceId: 'workspace',
    name: 'App',
    root: '/fixture',
    framework: 'react-native',
    reactNativeVersion: '0.62.3',
    token: 'test-pairing-token-value',
    metroEndpoints: [],
  });
  const close = await startSdkServer(store);
  const socket = new WebSocket(store.endpoint, { origin: store.endpoint.replace('ws:', 'http:') });
  try {
    await once(socket, 'open');
    const ready = once(socket, 'message');
    socket.send(
      JSON.stringify({
        type: 'hello',
        protocolVersion: 1,
        projectId: 'project',
        token: 'test-pairing-token-value',
        runtimeInstanceId: 'runtime',
        app: { id: 'app', name: 'App' },
      }),
    );
    await ready;
    expect(store.targets.size).toBe(1);
  } finally {
    socket.terminate();
    await close();
  }
});

it('rejects a foreign browser origin before SDK pairing', async () => {
  const store = new SessionStore();
  const close = await startSdkServer(store);
  const socket = new WebSocket(store.endpoint, { origin: 'https://unrelated.example' });
  socket.on('error', () => undefined);
  try {
    const status = await new Promise<number | undefined>((resolve) => {
      socket.once('unexpected-response', (_request, response) => {
        resolve(response.statusCode);
        response.resume();
      });
    });
    expect(status).toBe(401);
    expect(store.targets.size).toBe(0);
  } finally {
    socket.terminate();
    await close();
  }
});
