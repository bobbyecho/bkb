import { expect, it } from 'vitest';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { MetroConnections } from '../packages/agent/src/metro';
import { SessionStore } from '../packages/agent/src/store';
import { MAX_FRAME_BYTES } from '../packages/protocol/src/wire';
import { workspace } from './metro-harness';

it('preserves an explicitly selected IPv6 server instead of substituting an IPv4 server at the same port', async () => {
  let ipv4Requests = 0;
  let ipv6Requests = 0;
  const ipv4 = createServer((_request, response) => {
    ipv4Requests++;
    response.end('[]');
  });
  const ipv6 = createServer((_request, response) => {
    ipv6Requests++;
    response.end('[]');
  });
  ipv4.listen(0, '127.0.0.1');
  await once(ipv4, 'listening');
  const address = ipv4.address();
  if (!address || typeof address === 'string') throw new Error('Missing IPv4 test address.');
  const store = new SessionStore();
  const first = workspace('ipv6-workspace');
  const second = workspace('ipv4-workspace');
  store.projects.set(first.workspaceId, first);
  store.projects.set(second.workspaceId, second);
  const connections = new MetroConnections(store);
  try {
    ipv6.listen({ host: '::1', port: address.port, ipv6Only: true });
    await once(ipv6, 'listening');
    await connections.connect(first, `http://[::1]:${address.port}`);
    expect(ipv6Requests).toBe(1);
    expect(ipv4Requests).toBe(0);
    await expect(connections.connect(second, `http://127.0.0.1:${address.port}`)).rejects.toThrow(
      'another workspace',
    );
    expect(ipv4Requests).toBe(0);
  } finally {
    connections.close();
    ipv4.closeAllConnections();
    ipv6.closeAllConnections();
    await new Promise<void>((resolve) => ipv4.close(() => resolve()));
    await new Promise<void>((resolve) => ipv6.close(() => resolve()));
  }
});

it.each(['redirect', 'oversized'] as const)(
  'rejects %s discovery without attaching a runtime',
  async (mode) => {
    let requestCount = 0;
    const server = createServer((_request, response) => {
      requestCount++;
      if (mode === 'redirect') {
        response.statusCode = 302;
        response.setHeader('location', '/unexpected');
        response.end('[]');
      } else response.end(' '.repeat(MAX_FRAME_BYTES + 1) + '[]');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing discovery test address.');
    const store = new SessionStore();
    const project = workspace('bounded-discovery');
    store.projects.set(project.workspaceId, project);
    const connections = new MetroConnections(store);
    try {
      await expect(
        connections.connect(project, `http://127.0.0.1:${address.port}`),
      ).rejects.toThrow('Could not attach Metro');
      expect(requestCount).toBe(1);
      expect(store.snapshot().targets).toHaveLength(0);
    } finally {
      connections.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);
