import { describe, expect, it, vi } from 'vitest';
import { prepareConsoleCall } from '../packages/sdk/src/console-values';
import { BodyQueue } from '../packages/sdk/src/body-queue';
import { installConsoleCapture } from '../packages/sdk/src';
import { attachLoggerInternals } from '../packages/sdk/src/logger-internals';
import type { Logger } from '../packages/sdk/src';
import { serialize } from '../packages/sdk/src/serialize';
import { LOG_VALUE_PREVIEW_BYTES, isLogValuePreview } from '../packages/protocol/src';

const bytes = (text: string): number => Buffer.byteLength(text);

describe('console call preparation', () => {
  it('sends short arguments as they are, with no full text', () => {
    const call = prepareConsoleCall(['token valid', { id: 1 }, 7, null, undefined]);
    expect(call.payload).toEqual(['token valid', { id: 1 }, 7, null, '[undefined]']);
    expect(call.bodies).toEqual([]);
  });

  it('previews a long string with its UTF-8 size and an id, and keeps the full text', () => {
    const text = 'é'.repeat(5000);
    const call = prepareConsoleCall(['/outlets/15/dashboard', text]);
    const value = call.payload[1];
    expect(isLogValuePreview(value)).toBe(true);
    if (!isLogValuePreview(value)) return;
    expect(value.size).toBe(bytes(text));
    expect(bytes(value.preview)).toBeLessThanOrEqual(LOG_VALUE_PREVIEW_BYTES);
    expect(call.payload[0]).toBe('/outlets/15/dashboard');
    expect(call.bodies).toEqual([{ bodyId: value.bodyId, text }]);
  });

  it('keeps a large object whole as JSON text with no property, depth or node limit', () => {
    const wide = Object.fromEntries(
      Array.from({ length: 500 }, (_, index) => ['key' + index, index]),
    );
    let deep: unknown = 'bottom';
    for (let level = 0; level < 30; level++) deep = { next: deep };
    const call = prepareConsoleCall([{ wide, deep }]);
    const full = call.bodies[0]?.text ?? '';
    const parsed = JSON.parse(full) as { wide: Record<string, number> };
    expect(Object.keys(parsed.wide)).toHaveLength(500);
    expect(full).toContain('bottom');
    expect(serialize({ wide })).not.toEqual(parsed);
  });

  it('marks circular references and reads Errors as name, message and stack', () => {
    const loop: Record<string, unknown> = { name: 'loop' };
    loop.self = loop;
    const failure = new TypeError('bad value');
    const call = prepareConsoleCall([loop, failure, 5n]);
    expect(call.payload[0]).toEqual({ name: 'loop', self: '[circular]' });
    expect(call.payload[1]).toMatchObject({ name: 'TypeError', message: 'bad value' });
    expect(call.payload[2]).toBe('5');
  });

  it('shrinks the previews until the call fits one event', () => {
    const args = Array.from({ length: 30 }, (_, index) => String(index % 10).repeat(4000));
    const call = prepareConsoleCall(args, 20000);
    expect(bytes(JSON.stringify(call.payload))).toBeLessThanOrEqual(20000);
    expect(call.bodies).toHaveLength(args.length);
    expect(call.bodies.every((body) => body.text.length === 4000)).toBe(true);
  });

  it('leaves custom SDK log payloads to the serializer', () => {
    expect(serialize('x'.repeat(5000))).toBe('x'.repeat(4000) + '[truncated]');
  });
});

describe('long console values on the wire', () => {
  it('sends the frames of a log value with kind log, and Network frames without it', () => {
    const queue = new BodyQueue();
    queue.add('a', 'text', 'log');
    queue.add('b', 'text');
    expect(JSON.parse(queue.next() ?? '')).toMatchObject({ kind: 'log', bodyId: 'a' });
    expect(JSON.parse(queue.next() ?? '')).not.toHaveProperty('kind');
  });

  it('has the console capture send the call and its full values through the logger', () => {
    const original = vi.fn();
    vi.stubGlobal('console', {
      log: original,
      info: original,
      debug: original,
      warn: original,
      error: original,
    });
    const logConsole = vi.fn();
    const sendBody = vi.fn();
    const channel = { log: vi.fn(), table: vi.fn(), startSpan: vi.fn() };
    const logger = {
      ...channel,
      channel: () => channel,
      getConnectionState: () => 'connected',
      getDroppedEventCount: () => 0,
      disconnect: vi.fn(),
    } as unknown as Logger;
    attachLoggerInternals(logger, { logPayload: vi.fn(), sendBody, logConsole });
    const handle = installConsoleCapture({ enabled: true, logger });
    console.log('/outlets/15/dashboard', 'x'.repeat(6000));
    handle.dispose();
    vi.unstubAllGlobals();
    expect(logConsole).toHaveBeenCalledWith(
      expect.objectContaining({ name: '/outlets/15/dashboard', level: 'log' }),
    );
    expect(sendBody).toHaveBeenCalledWith(expect.any(String), 'x'.repeat(6000), 'log');
    expect(channel.log).not.toHaveBeenCalled();
  });
});
