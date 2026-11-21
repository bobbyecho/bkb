import { afterEach, expect, it, vi } from 'vitest';
import { createLogger, installConsoleCapture } from '../packages/sdk/src';
import type { Logger } from '../packages/sdk/src';
import { serialize } from '../packages/sdk/src/serialize';
const handles: Array<{ dispose(): void }> = [];
afterEach(() => {
  for (const handle of handles.splice(0)) handle.dispose();
  vi.unstubAllGlobals();
});
function fakeLogger(emit = vi.fn()): Logger {
  const channel = {
    log: emit,
    table: vi.fn(),
    startSpan: () => ({ id: '', end: vi.fn(), fail: vi.fn() }),
  };
  return {
    ...channel,
    channel: () => channel,
    getConnectionState: () => 'connected',
    getDroppedEventCount: () => 0,
    disconnect: vi.fn(),
  };
}
it('keeps a single console owner, preserves original calls and contains recursive logging', () => {
  const original = vi.fn(() => 'original-result');
  vi.stubGlobal('console', {
    log: original,
    info: original,
    debug: original,
    warn: original,
    error: original,
  });
  const emit = vi.fn(() => {
    console.debug('nested transport diagnostic');
  });
  const logger = fakeLogger(emit);
  const handle = installConsoleCapture({ enabled: true, logger });
  handles.push(handle);
  expect(handle.status).toBe('installed');
  expect(installConsoleCapture({ enabled: true, logger })).toBe(handle);
  expect(installConsoleCapture({ enabled: true, logger: fakeLogger() }).status).toBe('unavailable');
  const result: unknown = console.log('message', { safe: true });
  expect(result).toBe('original-result');
  expect(emit).toHaveBeenCalledTimes(1);
  expect(emit).toHaveBeenCalledWith('message', ['message', { safe: true }], { level: 'info' });
  expect(original).toHaveBeenCalledTimes(2);
  handle.dispose();
  expect(console.log).toBe(original);
});
it('preserves console exceptions and leaves third-party replacements intact on disposal', () => {
  const failure = new Error('original console failure');
  const original = vi.fn(() => {
    throw failure;
  });
  vi.stubGlobal('console', {
    log: original,
    info: original,
    debug: original,
    warn: original,
    error: original,
  });
  const emit = vi.fn();
  const handle = installConsoleCapture({ enabled: true, logger: fakeLogger(emit) });
  handles.push(handle);
  expect(() => console.error('failure')).toThrow(failure);
  expect(emit).toHaveBeenCalledTimes(1);
  const thirdParty = vi.fn();
  console.error = thirdParty;
  handle.dispose();
  expect(console.error).toBe(thirdParty);
});
it('forces production capture off before inspecting configuration, console or payloads', () => {
  vi.stubGlobal('__DEV__', false);
  const socket = vi.fn();
  vi.stubGlobal('WebSocket', socket);
  const logger = createLogger({
    enabled: true,
    get connection(): { endpoint: string; token: string } {
      throw new Error('read connection');
    },
    projectId: '',
    app: { id: '' },
  });
  const payload = new Proxy(
    {},
    {
      get() {
        throw new Error('read payload');
      },
      ownKeys() {
        throw new Error('enumerated payload');
      },
    },
  );
  logger.log('disabled', payload);
  logger.startSpan('disabled', payload).fail(payload);
  expect(logger.getConnectionState()).toBe('disabled');
  expect(installConsoleCapture({ enabled: true, logger }).status).toBe('disabled');
  expect(socket).not.toHaveBeenCalled();
});
it('does not invoke object/array accessors and bounds wide graphs and Error fields', () => {
  const getter = vi.fn(() => 'secret accessor');
  const array: unknown[] = [];
  Object.defineProperty(array, '0', { get: getter, enumerable: true });
  const object = Object.defineProperty({}, 'value', { get: getter, enumerable: true });
  expect(serialize([object, array])).toEqual([{ value: '[unavailable]' }, ['[unavailable]']]);
  expect(getter).not.toHaveBeenCalled();
  expect(JSON.stringify(serialize(Array.from({ length: 101 }, () => 1)))).toContain('array limit');
  const branch: Record<string, unknown> = {};
  const text = '界'.repeat(4000);
  for (let index = 0; index < 50; index++)
    branch['field-' + index] = Array.from({ length: 100 }, () => text);
  expect(JSON.stringify(serialize(branch)).length).toBeLessThan(17000);
  expect(JSON.stringify(serialize(new Error('x'.repeat(100000)))).length).toBeLessThan(17000);
  expect(JSON.stringify(serialize(new TypeError('failure')))).toContain('TypeError');
});
