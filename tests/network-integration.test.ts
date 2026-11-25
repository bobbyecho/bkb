import { createServer } from 'node:http';
import { expect, it } from 'vitest';
import { installNetworkCapture } from '../packages/sdk/src/network';
import type { NetworkEvent } from '../packages/sdk/src/network';

it('captures native fetch headers and cancellation without consuming or duplicating HTTP bodies', async () => {
  const hits: string[] = [];
  const server = createServer((request, response) => {
    hits.push(request.url ?? '');
    if (request.url === '/pending') return;
    response.writeHead(201, { 'Content-Type': 'text/plain' });
    response.end('application response');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP listener');
  const endpoint = 'http://127.0.0.1:' + address.port;
  const events: NetworkEvent[] = [];
  const target = { fetch, Request, URL };
  const capture = installNetworkCapture({ enabled: true, target, onEvent: (e) => events.push(e) });
  try {
    const request = new Request(endpoint + '/body?token=secret', { method: 'POST', body: 'input' });
    const response = await target.fetch(request);
    expect(response.bodyUsed).toBe(false);
    expect(await response.text()).toBe('application response');
    expect(events).toMatchObject([
      { phase: 'start', method: 'POST', url: endpoint + '/body?token=secret' },
      { phase: 'end', outcome: 'response', status: 201, boundary: 'headers' },
    ]);
    const controller = new AbortController();
    const pending = target.fetch(endpoint + '/pending', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(events.at(-1)).toMatchObject({ phase: 'end', outcome: 'abort' });
    expect(hits.filter((url) => url.startsWith('/body'))).toHaveLength(1);
  } finally {
    capture.dispose();
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
