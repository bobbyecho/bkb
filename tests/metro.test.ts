import { expect, it } from 'vitest';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { WebSocketServer } from 'ws';
import { MetroConnections } from '../packages/agent/src/metro';
import { SessionStore } from '../packages/agent/src/store';
import type { Project } from '../packages/protocol/src/models';

const workspace: Project = {
  id: 'metro-project',
  workspaceId: 'metro-workspace',
  name: 'Metro fixture',
  root: '/fixture',
  framework: 'react-native',
  reactNativeVersion: '0.70.15',
  token: 'fixture-token',
  metroEndpoints: [],
};

it('attaches one reloadable engine with a matching Origin and receives real console frames', async () => {
  let endpoint = '';
  const server = createServer((_request, response) => {
    const origin = endpoint.replace('127.0.0.1', '[::1]').replace('http:', 'ws:');
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify(
        [1, -1].map((page) => ({
          id: 'engine-' + page,
          webSocketDebuggerUrl: `${origin}/inspector/debug?device=first&page=${page}`,
        })),
      ),
    );
  });
  const sockets = new WebSocketServer({ server });
  const requests: { origin: string | undefined; page: string | null }[] = [];
  sockets.on('connection', (socket, request) => {
    requests.push({
      origin: request.headers.origin,
      page: new URL(request.url ?? '/', endpoint).searchParams.get('page'),
    });
    socket.once('message', () =>
      socket.send(
        JSON.stringify({
          method: 'Runtime.consoleAPICalled',
          params: { type: 'log', args: [{ value: 'Fixture console frame' }] },
        }),
      ),
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test server address.');
  endpoint = `http://127.0.0.1:${address.port}`;
  const store = new SessionStore();
  const project = { ...workspace, metroEndpoints: [] };
  store.projects.set(project.workspaceId, project);
  const connections = new MetroConnections(store);
  try {
    await connections.connect(project, endpoint);
    await expect.poll(() => store.snapshot().events.length).toBe(1);
    expect(requests).toEqual([{ origin: endpoint, page: '-1' }]);
    expect(store.snapshot().events[0]?.name).toBe('Fixture console frame');
    expect(store.snapshot().events[0]?.workspaceId).toBe(project.workspaceId);
    connections.closeWorkspace(project.workspaceId);
    await expect.poll(() => [...store.targets.values()][0]?.status).toBe('disconnected');
  } finally {
    connections.close();
    for (const socket of sockets.clients) socket.terminate();
    await new Promise<void>((resolve) => sockets.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
