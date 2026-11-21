import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import { once } from 'node:events';
import { WebSocket, WebSocketServer } from 'ws';
import type { Project } from '../packages/protocol/src/models';

export function workspace(name: string): Project {
  return {
    id: 'shared-logical-project',
    workspaceId: name,
    name,
    root: '/test/' + name,
    framework: 'react-native',
    reactNativeVersion: '0.70.15',
    token: 'test-pairing-token',
    metroEndpoints: [],
  };
}

export async function metroHarness(label: string, holdDiscovery = false) {
  let endpoint = '';
  const pending: ServerResponse[] = [];
  const origins: (string | undefined)[] = [];
  let discoveryCount = 0;
  const reply = (response: ServerResponse): void => {
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify([
        {
          id: 'shared-page',
          title: label,
          webSocketDebuggerUrl:
            endpoint.replace('http:', 'ws:') + '/inspector/debug?device=1&page=-1',
        },
      ]),
    );
  };
  const server = createServer((_request, response) => {
    discoveryCount++;
    if (holdDiscovery) pending.push(response);
    else reply(response);
  });
  const sockets = new WebSocketServer({ server });
  sockets.on('connection', (socket, request) => {
    origins.push(request.headers.origin);
    socket.once('message', () => socket.send(consoleFrame(label)));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing Metro test address.');
  endpoint = `http://127.0.0.1:${address.port}`;
  return {
    endpoint,
    origins,
    pending,
    discoveryCount: () => discoveryCount,
    release: () => {
      for (const response of pending.splice(0)) reply(response);
    },
    sendLog: (name: string) => broadcast(sockets, consoleFrame(name)),
    resetRuntime: () =>
      broadcast(sockets, JSON.stringify({ method: 'Runtime.executionContextsCleared' })),
    close: async () => {
      for (const socket of sockets.clients) socket.terminate();
      server.closeAllConnections();
      await new Promise<void>((resolve) => sockets.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function consoleFrame(name: string): string {
  return JSON.stringify({
    method: 'Runtime.consoleAPICalled',
    params: { type: 'log', args: [{ value: name }] },
  });
}

async function broadcast(server: WebSocketServer, frame: string): Promise<void> {
  for (const socket of server.clients) {
    if (socket.readyState !== WebSocket.OPEN) continue;
    const pong = once(socket, 'pong');
    socket.send(frame);
    socket.ping();
    await pong;
  }
}
