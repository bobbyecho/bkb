import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger, getLogger } from '../packages/sdk/src/index';
import { serialize } from '../packages/sdk/src/serialize';
import type { Logger } from '../packages/sdk/src/types';

const loggers: Logger[] = [];
afterEach(() => {
  for (const logger of loggers.splice(0)) logger.disconnect();
});

describe('generic SDK contracts', () => {
  it('does not inspect payloads or initialize WebSocket when disabled', () => {
    const connect = vi.fn();
    vi.stubGlobal('WebSocket', connect);
    const payload = {
      get value() {
        throw new Error('must not read');
      },
    };
    const logger = createLogger({
      enabled: false,
      config: { projectId: '', token: '', connection: { endpoint: '' }, app: { id: '' } },
    });
    logger.log('disabled', payload);
    logger.channel('sqlite').log('disabled', payload);
    logger.startSpan('disabled', payload).end(payload);
    expect(logger.getConnectionState()).toBe('disabled');
    expect(connect).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('serializes cycles and throwing getters, and shows secret-named fields, without breaking the app', () => {
    const payload: Record<string, unknown> = { token: 'private', answer: 42 };
    payload.self = payload;
    Object.defineProperty(payload, 'broken', {
      enumerable: true,
      get() {
        throw new Error('getter');
      },
    });
    expect(serialize(payload)).toEqual({
      token: 'private',
      answer: 42,
      self: '[circular]',
      broken: '[unavailable]',
    });
  });

  it('bounds oversized and deeply nested payloads', () => {
    expect(JSON.stringify(serialize({ text: 'x'.repeat(100000) })).length).toBeLessThan(17000);
    expect(JSON.stringify(serialize({ a: { b: { c: { d: { e: { f: 'value' } } } } } }))).toContain(
      'depth limit',
    );
  });

  it('reuses logger initialization and releases the identity after disconnect', () => {
    const config = {
      enabled: true,
      config: {
        projectId: 'test',
        token: 'token',
        connection: { endpoint: 'ws://127.0.0.1:1' },
        app: { id: 'test' },
      },
    };
    const first = createLogger(config);
    loggers.push(first);
    expect(createLogger(config)).toBe(first);
    first.disconnect();
    const next = createLogger(config);
    loggers.push(next);
    expect(next).not.toBe(first);
    first.disconnect();
    expect(createLogger(config)).toBe(next);
  });
});

it('snapshots configuration and makes retained channels inert after disconnect', () => {
  class Socket {
    static current: Socket;
    readyState = 1;
    bufferedAmount = 0;
    onopen?: () => void;
    onmessage?: (event: { data: string }) => void;
    send = vi.fn();
    close = vi.fn();
    constructor() {
      Socket.current = this;
    }
  }
  vi.stubGlobal('WebSocket', Socket);
  const config = {
    enabled: true,
    config: {
      projectId: 'snapshot',
      token: 'original-token',
      connection: { endpoint: 'ws://127.0.0.1:1' },
      app: { id: 'com.example', name: 'Original' },
    },
    tags: { environment: 'original' },
  };
  const logger = createLogger(config);
  loggers.push(logger);
  const channel = logger.channel('retained');
  try {
    config.config.token = 'mutated-token';
    config.config.app.name = 'Mutated';
    config.tags.environment = 'mutated';
    Socket.current.onopen?.();
    const greeting: unknown = Socket.current.send.mock.calls[0]?.[0];
    expect(typeof greeting === 'string' ? JSON.parse(greeting) : null).toMatchObject({
      token: 'original-token',
      app: { name: 'Original' },
    });
    Socket.current.onmessage?.({ data: JSON.stringify({ type: 'ready', protocolVersion: 1 }) });
    logger.log('configuration snapshot');
    const frame: unknown = Socket.current.send.mock.calls.at(-1)?.[0];
    expect(typeof frame === 'string' ? JSON.parse(frame) : null).toMatchObject({
      events: [{ tags: { environment: 'original' } }],
    });
    logger.disconnect();
    const inspected = vi.fn(() => {
      throw new Error('Inspected stopped payload');
    });
    channel.log('stopped', new Proxy({}, { ownKeys: inspected }));
    expect(inspected).not.toHaveBeenCalled();
  } finally {
    logger.disconnect();
    vi.unstubAllGlobals();
  }
});

describe('logger creation order', () => {
  it('warns when a later logger asks for an inspector the first one lacks', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const base = {
      enabled: true,
      config: {
        projectId: 'warn',
        token: 'token',
        connection: { endpoint: 'ws://127.0.0.1:1' },
        app: { id: 'warn' },
      },
    };
    const inspector = {
      instanceId: 'inspector',
      enabled: true,
      measure: () => Promise.reject(new Error('unused')),
      inspect: () => Promise.reject(new Error('unused')),
      dispose: () => undefined,
    };
    const first = createLogger(base);
    loggers.push(first);
    expect(createLogger({ ...base, inspector })).toBe(first);
    expect(warn).toHaveBeenCalledOnce();
    first.disconnect();
    const withInspector = createLogger({ ...base, inspector });
    loggers.push(withInspector);
    warn.mockClear();
    expect(createLogger({ ...base, inspector })).toBe(withInspector);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('returns the created logger, or an inert one when none exists', () => {
    expect(getLogger().getConnectionState()).toBe('disabled');
    const created = createLogger({
      enabled: true,
      config: {
        projectId: 'get',
        token: 'token',
        connection: { endpoint: 'ws://127.0.0.1:1' },
        app: { id: 'get' },
      },
    });
    loggers.push(created);
    expect(getLogger()).toBe(created);
  });
});
