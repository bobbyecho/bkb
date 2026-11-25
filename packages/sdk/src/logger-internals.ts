import type { JsonValue, Logger, LogLevel } from './types';

// What BKB's own collectors need from a logger beyond its public API. The network reporter
// sends events whose payload it already bounded (a 32 KB body preview would not survive the
// serializer's limits) and full bodies on their own wire message.
export interface LoggerInternals {
  logPayload(channel: string, name: string, payload: JsonValue, correlationId: string): void;
  sendBody(bodyId: string, text: string, kind?: 'network' | 'log'): void;
  // A console call: the arguments are already prepared (see console-values.ts), the event keeps
  // the call site of the app's own code.
  logConsole(call: { name: string; level: LogLevel; payload: JsonValue[] }): void;
}

declare const global: { __BKB_LOGGER_INTERNALS_V1__?: WeakMap<Logger, LoggerInternals> };
const localInternals = new WeakMap<Logger, LoggerInternals>();

// Kept on the global object like the logger registry: Metro can load the SDK twice.
function internals(): WeakMap<Logger, LoggerInternals> {
  if (typeof global === 'undefined') return localInternals;
  if (!global.__BKB_LOGGER_INTERNALS_V1__) global.__BKB_LOGGER_INTERNALS_V1__ = new WeakMap();
  return global.__BKB_LOGGER_INTERNALS_V1__;
}

export function attachLoggerInternals(logger: Logger, value: LoggerInternals): void {
  internals().set(logger, value);
}

export function loggerInternals(logger: Logger): LoggerInternals | undefined {
  return internals().get(logger);
}
