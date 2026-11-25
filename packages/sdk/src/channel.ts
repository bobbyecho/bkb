import { safeTags } from './configuration';
import { callsiteTag } from './callsite';
import type { SdkEvent } from '../../protocol/src/wire';
import { serialize } from './serialize';
import { createId } from './types';
import type { LogChannel, LogOptions, Span } from './types';

type EmitEvent = (event: Omit<SdkEvent, 'sequence' | 'eventId' | 'timestamp'>) => void;

function clock(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function createChannel(
  channel: string,
  emit: EmitEvent,
  active: () => boolean = () => true,
): LogChannel {
  function write(
    name: string,
    data: unknown,
    kind: SdkEvent['kind'],
    options: LogOptions = {},
    extra: Partial<SdkEvent> = {},
  ): void {
    if (!active()) return;
    try {
      emit({
        channel: channel.slice(0, 128) || 'custom',
        name: name.slice(0, 512) || 'event',
        kind,
        level:
          options.level === 'debug' ||
          options.level === 'log' ||
          options.level === 'warn' ||
          options.level === 'error'
            ? options.level
            : 'info',
        payload: serialize(data),
        // Internal channels (network, renders) are not log calls in the app's code.
        tags: safeTags({
          ...(channel.startsWith('bkb.') ? {} : callsiteTag()),
          ...options.tags,
        }),
        ...extra,
        ...(options.correlationId ? { correlationId: options.correlationId.slice(0, 256) } : {}),
      });
    } catch {
      /* Logging must not fail the application operation. */
    }
  }
  return {
    log: (name, data, options) => write(name, data, 'log', options),
    table: (name, rows, options) => write(name, rows, 'table', options),
    startSpan: (name, data, options) => createSpan(name, data, options, write),
  };
}

function createSpan(
  name: string,
  data: unknown,
  options: LogOptions | undefined,
  write: (
    name: string,
    data: unknown,
    kind: SdkEvent['kind'],
    options?: LogOptions,
    extra?: Partial<SdkEvent>,
  ) => void,
): Span {
  const id = createId();
  const started = clock();
  let completed = false;
  write(name, data, 'span-start', options, { spanId: id });
  function settle(result: unknown, failed: boolean): void {
    if (completed) return;
    completed = true;
    try {
      write(
        name,
        result,
        'span-end',
        { ...options, level: failed ? 'error' : (options?.level ?? 'info') },
        { spanId: id, durationMs: Math.max(0, clock() - started) },
      );
    } catch {
      /* Span settlement must not interrupt application work. */
    }
  }
  return { id, end: (result) => settle(result, false), fail: (error) => settle(error, true) };
}
