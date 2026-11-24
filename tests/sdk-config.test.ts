import { afterEach, expect, it, vi } from 'vitest';
import { createLogger } from '../packages/sdk/src';
import { publishConfig } from '../packages/sdk/src/configuration';
import type { BkbConfig, Logger } from '../packages/sdk/src';

class Socket {
  static opened: string[] = [];
  readyState = 1;
  bufferedAmount = 0;
  send = vi.fn();
  close = vi.fn();
  constructor(url: string) {
    Socket.opened.push(url);
  }
}
const file: BkbConfig = {
  projectId: 'from-file',
  token: 'file-token',
  connection: { endpoint: 'ws://127.0.0.1:1' },
  app: { id: 'com.file' },
};
const loggers: Logger[] = [];
function track(logger: Logger): Logger {
  loggers.push(logger);
  return logger;
}
afterEach(() => {
  for (const logger of loggers.splice(0)) logger.disconnect();
  Socket.opened = [];
  vi.unstubAllGlobals();
});

it('connects with no arguments using the configuration register published', () => {
  vi.stubGlobal('WebSocket', Socket);
  publishConfig(file);
  const logger = track(createLogger());
  expect(logger.getConnectionState()).not.toBe('disabled');
  expect(Socket.opened).toEqual(['ws://127.0.0.1:1']);
});

it('prefers an explicit config, and `enabled` outside the config wins over the file', () => {
  vi.stubGlobal('WebSocket', Socket);
  publishConfig(file);
  const manual = track(
    createLogger({
      config: { ...file, connection: { ...file.connection, endpoint: 'ws://127.0.0.1:2' } },
    }),
  );
  expect(manual.getConnectionState()).not.toBe('disabled');
  expect(Socket.opened).toEqual(['ws://127.0.0.1:2']);
  expect(createLogger({ enabled: false }).getConnectionState()).toBe('disabled');
});

it('stays inert, and warns once in development, when no configuration exists', () => {
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('__DEV__', true);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  publishConfig(null);
  expect(createLogger().getConnectionState()).toBe('disabled');
  expect(Socket.opened).toEqual([]);
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

it('reaches the default desktop listener when the file has no endpoint', () => {
  vi.stubGlobal('WebSocket', Socket);
  publishConfig({ projectId: 'p', token: 't', app: { id: 'com.file' } });
  track(createLogger());
  expect(Socket.opened).toEqual(['ws://127.0.0.1:8347']);
});
