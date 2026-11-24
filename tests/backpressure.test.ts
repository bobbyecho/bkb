import { expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { parseJsonFrame, sdkBatchSchema, sdkHelloSchema } from '../packages/protocol/src/index';
import { decodeFrame } from '../packages/agent/src/frames';
import { createLogger } from '../packages/sdk/src/index';
import type { SdkEvent } from '../packages/protocol/src/wire';

it('bounds SDK capture and permits only one unacknowledged batch', async () => {
  const batches: SdkEvent[][] = [];
  let client: WebSocket | undefined;
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  server.on('connection', (socket) => {
    client = socket;
    socket.on('message', (frame) => {
      const message = parseJsonFrame(decodeFrame(frame));
      if (sdkHelloSchema.safeParse(message).success)
        socket.send(JSON.stringify({ type: 'ready', protocolVersion: 1 }));
      else batches.push(sdkBatchSchema.parse(message).events);
    });
  });
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (typeof address !== 'object' || !address) throw new Error('Missing server address');
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: 'project',
      token: 'test-pairing-token',
      connection: { endpoint: `ws://127.0.0.1:${address.port}` },
      app: { id: 'app' },
    },
  });
  try {
    for (let index = 0; index < 1000; index++) logger.log('event', { index });
    await expect.poll(() => batches.length).toBe(1);
    expect(logger.getDroppedEventCount()).toBe(800);
    for (let index = 0; index < 500; index++) logger.log('later', { index });
    expect(batches).toHaveLength(1);
    expect(logger.getDroppedEventCount()).toBe(1300);
    if (!client) throw new Error('Missing client');
    client.send(JSON.stringify({ type: 'ack', sequence: batches[0]?.at(-1)?.sequence }));
    await expect.poll(() => batches.length).toBe(2);
    // A batch is capped by size as well as by count, and each event now carries its call site.
    expect(batches[1]?.length).toBeGreaterThanOrEqual(90);
    expect(batches[1]?.length).toBeLessThanOrEqual(100);
  } finally {
    logger.disconnect();
    for (const socket of server.clients) socket.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
