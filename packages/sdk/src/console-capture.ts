import { loggingEnabled } from './environment';
import { prepareConsoleCall } from './console-values';
import { loggerInternals } from './logger-internals';
import type { Logger, LogLevel } from './types';
export interface ConsoleCapture {
  readonly status: 'installed' | 'disabled' | 'unavailable';
  dispose(): void;
}
interface Owner {
  logger: Logger;
  handle: ConsoleCapture;
}
declare const global: { __BKB_CONSOLE_V1__?: Owner };
let local: Owner | undefined;
function owner(): Owner | undefined {
  return typeof global === 'undefined' ? local : global.__BKB_CONSOLE_V1__;
}
function assign(value: Owner | undefined): void {
  if (typeof global === 'undefined') local = value;
  else if (value) global.__BKB_CONSOLE_V1__ = value;
  else delete global.__BKB_CONSOLE_V1__;
}
export function releaseConsole(logger: Logger): void {
  const current = owner();
  if (current?.logger === logger) current.handle.dispose();
}
// `enabled` defaults to on; the SDK still stays inert outside development builds.
export function installConsoleCapture(options: {
  enabled?: boolean;
  logger: Logger;
}): ConsoleCapture {
  const empty = (status: 'disabled' | 'unavailable'): ConsoleCapture => ({
    status,
    dispose: () => undefined,
  });
  if (!loggingEnabled(options.enabled ?? true)) return empty('disabled');
  if (options.logger.getConnectionState() === 'disabled') return empty('disabled');
  const existing = owner();
  if (existing) return existing.logger === options.logger ? existing.handle : empty('unavailable');
  const restorers: Array<() => void> = [];
  let active = true;
  let busy = false;
  const channel = options.logger.channel('console');
  const methods = ['log', 'info', 'debug', 'warn', 'error'] as const;
  try {
    for (const method of methods) {
      const descriptor = Object.getOwnPropertyDescriptor(console, method);
      const original = console[method]?.bind(console);
      if (typeof original !== 'function') continue;
      const wrapper = wrapConsole(
        original,
        (args) => {
          const level: LogLevel = method;
          const name = typeof args[0] === 'string' ? args[0] : 'console.' + method;
          const internals = loggerInternals(options.logger);
          if (!internals) {
            channel.log(name, args, { level });
            return;
          }
          const call = prepareConsoleCall(args);
          internals.logConsole({ name, level, payload: call.payload });
          for (const body of call.bodies) internals.sendBody(body.bodyId, body.text, 'log');
        },
        () => active,
        () => busy,
        (value) => {
          busy = value;
        },
      );
      Object.defineProperty(console, method, {
        configurable: true,
        enumerable: descriptor?.enumerable ?? true,
        writable: true,
        value: wrapper,
      });
      restorers.push(() => {
        try {
          if (console[method] !== wrapper) return;
          if (descriptor) Object.defineProperty(console, method, descriptor);
          else Reflect.deleteProperty(console, method);
        } catch {
          /* A host-owned console may become immutable after installation. */
        }
      });
    }
  } catch {
    active = false;
    for (const restore of restorers.reverse()) restore();
    return empty('unavailable');
  }
  if (!restorers.length) return empty('unavailable');
  const handle: ConsoleCapture = {
    status: 'installed',
    dispose: () => {
      if (!active) return;
      active = false;
      for (const restore of restorers.reverse()) restore();
      if (owner()?.handle === handle) assign(undefined);
    },
  };
  assign({ logger: options.logger, handle });
  return handle;
}

function wrapConsole(
  original: (...args: unknown[]) => void,
  emit: (args: unknown[]) => void,
  active: () => boolean,
  busy: () => boolean,
  setBusy: (value: boolean) => void,
): (...args: unknown[]) => unknown {
  return (...args) => {
    if (!active() || busy()) return Reflect.apply(original, console, args);
    setBusy(true);
    try {
      return Reflect.apply(original, console, args);
    } finally {
      try {
        emit(args);
      } catch {
        /* Preserve original console returns and exceptions. */
      }
      setBusy(false);
    }
  };
}
