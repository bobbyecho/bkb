import { sdkBatchSchema } from '../packages/protocol/src';
import { afterEach, expect, it, vi } from 'vitest';
import { LoggerTransport } from '../packages/sdk/src/transport';
class TestSocket {
  static instances: TestSocket[] = [];
  readyState = 1;
  bufferedAmount = 0;
  onopen?: () => void;
  onmessage?: (message: { data: string }) => void;
  onerror?: () => void;
  onclose?: (event: { code: number }) => void;
  send = vi.fn();
  close = vi.fn();
  constructor() {
    TestSocket.instances.push(this);
  }
  message(value: unknown): void {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  TestSocket.instances = [];
});
function connect() {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', TestSocket);
  const transport = new LoggerTransport(
    {
      enabled: true,
      projectId: 'project',
      connection: { endpoint: 'ws://127.0.0.1:1', token: 'private-token' },
      app: { id: 'com.example' },
    },
    'runtime',
  );
  const socket = TestSocket.instances[0];
  if (!socket) throw new Error('No socket');
  socket.onopen?.();
  socket.message({ type: 'ready', protocolVersion: 1 });
  return { transport, socket };
}
it('answers negotiated session liveness without creating recursive log events', () => {
  const { transport, socket } = connect();
  try {
    const nonce = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    socket.message({ type: 'session-ping', nonce });
    expect(socket.send).toHaveBeenLastCalledWith(JSON.stringify({ type: 'session-pong', nonce }));
    expect(transport.getState()).toBe('connected');
  } finally {
    transport.disconnect();
  }
});
it('ignores obsolete socket callbacks and stops retrying a policy-rejected replacement', async () => {
  const { transport, socket } = connect();
  try {
    socket.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(1000);
    const replacement = TestSocket.instances[1];
    if (!replacement) throw new Error('No replacement');
    replacement.onopen?.();
    replacement.message({ type: 'ready', protocolVersion: 1 });
    socket.onerror?.();
    socket.onclose?.({ code: 1006 });
    socket.message({ type: 'ready', protocolVersion: 2 });
    expect(transport.getState()).toBe('connected');
    expect(replacement.close).not.toHaveBeenCalled();
    replacement.onclose?.({ code: 1008 });
    await vi.advanceTimersByTimeAsync(60000);
    expect(TestSocket.instances).toHaveLength(2);
    expect(transport.getState()).toBe('disconnected');
  } finally {
    transport.disconnect();
  }
});

it('times out a socket that never opens and reconnects without late callbacks taking ownership', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', TestSocket);
  const transport = new LoggerTransport(
    {
      enabled: true,
      projectId: 'test',
      connection: { endpoint: 'ws://127.0.0.1:1', token: 'private-token' },
      app: { id: 'com.example' },
    },
    'runtime',
  );
  try {
    await vi.advanceTimersByTimeAsync(5000);
    expect(transport.getState()).toBe('disconnected');
    await vi.advanceTimersByTimeAsync(1000);
    expect(TestSocket.instances).toHaveLength(2);
    TestSocket.instances[0]?.onopen?.();
    expect(TestSocket.instances[0]?.send).not.toHaveBeenCalled();
  } finally {
    transport.disconnect();
  }
});

it('bounds queued Unicode by bytes and emits complete UTF-8 batches below the frame budget', () => {
  const { transport, socket } = connect();
  try {
    for (let sequence = 0; sequence < 200; sequence++)
      transport.enqueue({
        eventId: String(sequence),
        sequence,
        timestamp: 1,
        channel: 'unicode',
        name: 'Unicode',
        level: 'info',
        kind: 'log',
        tags: {},
        payload: '界'.repeat(4000),
      });
    expect(transport.getDropped()).toBeGreaterThan(100);
    const first: unknown = socket.send.mock.calls.at(-1)?.[0];
    if (typeof first !== 'string') throw new Error('No first batch');
    const batch = sdkBatchSchema.parse(JSON.parse(first));
    socket.message({ type: 'ack', sequence: batch.events.at(-1)?.sequence });
    const next: unknown = socket.send.mock.calls.at(-1)?.[0];
    if (typeof next !== 'string') throw new Error('No next batch');
    expect(Buffer.byteLength(next)).toBeLessThanOrEqual(60000);
    expect(sdkBatchSchema.parse(JSON.parse(next)).events.length).toBeGreaterThan(1);
  } finally {
    transport.disconnect();
  }
});
