import { expect, it } from 'vitest';
import WebSocket from 'ws';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import { createNetworkReporter, installNetworkCapture } from '../packages/sdk/src/network';
import { NETWORK_BODY_GONE, NETWORK_CHANNEL, networkRows } from '../packages/protocol/src';
import { NetworkTestXhr } from './network-harness';
import { fixtureProject } from './project-harness';

function readAll(store: SessionStore, workspaceId: string, targetId: string, bodyId: string) {
  let text = '';
  for (;;) {
    const part = store.networkBodies.read({ workspaceId, targetId, bodyId, offset: text.length });
    text += part.text;
    if (part.done) return text;
  }
}

it('sends a large response body to the agent once, kept for the runtime that sent it', async () => {
  const store = new SessionStore();
  const close = await startSdkServer(store);
  const project = fixtureProject('bodies');
  const other = fixtureProject('other');
  store.projects.set(project.workspaceId, project);
  store.projects.set(other.workspaceId, other);
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: store.endpoint },
      app: { id: 'com.example', name: 'Bodies' },
    },
  });
  const large = JSON.stringify({ rows: Array.from({ length: 30000 }, (_, id) => ({ id })) });
  class Xhr extends NetworkTestXhr {
    override complete(status = 200): void {
      this.readyState = 4;
      this.status = status;
      this.responseText = large;
      this.dispatchEvent(new Event('load'));
      this.dispatchEvent(new Event('loadend'));
    }
  }
  const reporter = createNetworkReporter(logger);
  const capture = installNetworkCapture({
    enabled: true,
    target: { XMLHttpRequest: Xhr },
    onEvent: reporter.onEvent,
  });
  try {
    await expect.poll(() => store.targets.size).toBe(1);
    const target = [...store.targets.values()][0];
    if (!target) throw new Error('Expected the app runtime');
    const xhr = new Xhr();
    xhr.open('GET', 'http://host/rows');
    xhr.send();
    xhr.complete(200);
    await expect
      .poll(() => networkRows(store.snapshot().events, target).rows[0]?.end?.response?.body)
      .toMatchObject({ truncated: true, size: large.length });
    const body = networkRows(store.snapshot().events, target).rows[0]?.end?.response?.body;
    const bodyId = body?.bodyId ?? '';
    await expect.poll(() => store.networkBodies.retainedBytes).toBe(large.length);
    expect(readAll(store, project.workspaceId, target.id, bodyId)).toBe(large);
    expect(() =>
      store.networkBodies.read({
        workspaceId: other.workspaceId,
        targetId: target.id,
        bodyId,
        offset: 0,
      }),
    ).toThrow(NETWORK_BODY_GONE);
    store.clearEvents({
      workspaceId: project.workspaceId,
      targetId: 'all',
      deviceId: 'all',
      metroEndpoint: 'all',
      layer: 'console',
      channel: NETWORK_CHANNEL,
    });
    expect(store.networkBodies.retainedBytes).toBe(0);
  } finally {
    capture.dispose();
    logger.disconnect();
    await close();
  }
});

it('refuses body frames from a socket that has not paired', async () => {
  const store = new SessionStore();
  const close = await startSdkServer(store);
  const socket = new WebSocket(store.endpoint);
  try {
    await new Promise((resolve) => socket.once('open', resolve));
    const closed = new Promise<number>((resolve) => socket.once('close', resolve));
    socket.send(
      JSON.stringify({ type: 'network-body', bodyId: 'b', index: 0, last: true, text: 'x' }),
    );
    expect(await closed).toBe(1008);
    expect(store.networkBodies.retainedBytes).toBe(0);
  } finally {
    socket.terminate();
    await close();
  }
});
