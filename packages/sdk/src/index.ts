import { diagnosticChannels } from './diagnostic-channels';
import { loggingEnabled } from './environment';
import { resolveLogger, snapshotConfig, safeTags } from './configuration';
import { releaseConsole } from './console-capture';
export { installConsoleCapture } from './console-capture';
export type { ConsoleCapture } from './console-capture';
import { createChannel } from './channel';
import { PLUGIN_CHANNELS } from '../../protocol/src/plugin-channels';
import { LoggerTransport } from './transport';
import { attachLoggerInternals } from './logger-internals';
import { createId } from './types';
import { callsiteTag } from './callsite';
import { CONSOLE_CAPTURE_CHANNEL } from '../../protocol/src/metro-client-log';
import type { JsonValue, Logger, LoggerConfig, LoggerOptions, LogChannel, LogLevel } from './types';

export type {
  Logger,
  LoggerOptions,
  LoggerExtras,
  ConnectionOptions,
  BkbConfig,
  RuntimeMetadata,
  LogOptions,
  LogChannel,
  Span,
  ConnectionState,
  JsonValue,
  LogLevel,
} from './types';

declare const global: { __BKB_LOGGERS_V1__?: Map<string, Logger> };
const localRegistry = new Map<string, Logger>();

function registry(): Map<string, Logger> {
  if (typeof global === 'undefined') return localRegistry;
  if (!global.__BKB_LOGGERS_V1__) global.__BKB_LOGGERS_V1__ = new Map();
  return global.__BKB_LOGGERS_V1__;
}

// Loggers created with an element inspector. A later createLogger/startBkb for the same
// app returns the first logger, so a missing inspector would otherwise go unnoticed.
const withInspector = new WeakSet<Logger>();

function warnInspectorDropped(): void {
  console.warn(
    '[BKB] A logger for this app already exists, so the element inspector and reload ' +
      'callback were not attached. Call startBkb before anything calls createLogger: ' +
      "import the file that calls it first in your app's entry file.",
  );
}

function disabledLogger(state: 'disabled' | 'disconnected' = 'disabled'): Logger {
  const channel: LogChannel = {
    log: () => undefined,
    table: () => undefined,
    startSpan: () => ({ id: 'disabled', end: () => undefined, fail: () => undefined }),
  };
  return {
    ...channel,
    channel: () => channel,
    getConnectionState: () => state,
    getDroppedEventCount: () => 0,
    disconnect: () => undefined,
  };
}

// The logger `@bkbdev/core/register` started, or an inert one when none exists (release builds,
// an unpaired machine). Use it to log without importing the configuration file.
export function getLogger(): Logger {
  return registry().values().next().value ?? disabledLogger();
}

// Connects the app to BKB. With no arguments it uses the project's bkb.config.json that
// `@bkbdev/core/register` reads; pass `config` only when the Babel plugin cannot find that file.
export function createLogger(options: LoggerOptions = {}): Logger {
  // Release builds and an explicit `enabled: false` return before anything is read.
  if (!loggingEnabled(options.enabled ?? true)) return disabledLogger();
  let config: LoggerConfig;
  try {
    const resolved = resolveLogger(options);
    if (!loggingEnabled(resolved.enabled)) return disabledLogger();
    config = snapshotConfig(resolved);
  } catch {
    return disabledLogger('disconnected');
  }
  const key = JSON.stringify([
    config.projectId,
    config.connection.endpoint,
    config.connection.token,
    config.app,
  ]);
  const instances = registry();
  const existing = instances.get(key);
  if (existing) {
    if (config.inspector?.enabled && !withInspector.has(existing)) warnInspectorDropped();
    return existing;
  }
  if (instances.size >= 16) return disabledLogger('disconnected');
  const runtimeInstanceId = createId();
  const channels = diagnosticChannels(config, runtimeInstanceId);
  const pluginStops: Array<() => void> = [];
  const transport = new LoggerTransport(config, runtimeInstanceId, channels.extension, () => {
    releaseConsole(logger);
    channels.dispose();
    for (const stop of pluginStops.splice(0)) stop();
  });
  let sequence = 0;
  const emit: Parameters<typeof createChannel>[1] = (event) =>
    transport.enqueue({
      ...event,
      tags: safeTags({ ...config.tags, ...event.tags }),
      eventId: createId(),
      sequence: sequence++,
      timestamp: Date.now(),
    });
  const renders = createChannel('bkb.renders', emit, () => transport.acceptsEvents());
  channels.connect(
    (message) => transport.sendDiagnostic(message),
    (event) => renders.log('render', event, { correlationId: event.instanceId }),
  );
  for (const provider of config.pluginProviders ?? []) {
    const channel = createChannel(PLUGIN_CHANNELS[provider.capability], emit, () =>
      transport.acceptsEvents(),
    );
    pluginStops.push(provider.subscribe((event) => channel.log('update', event)));
  }
  const logger: Logger = {
    ...createChannel('custom', emit, () => transport.acceptsEvents()),
    channel: (name) => createChannel(name, emit, () => transport.acceptsEvents()),
    getConnectionState: () => transport.getState(),
    getDroppedEventCount: () => transport.getDropped(),
    disconnect: () => {
      releaseConsole(logger);
      transport.disconnect();
      if (instances.get(key) === logger) instances.delete(key);
    },
  };
  attachLoggerInternals(logger, {
    logPayload: (channel, name, payload, correlationId) => {
      if (transport.acceptsEvents())
        emit({ channel, name, kind: 'log', level: 'info', payload, tags: {}, correlationId });
    },
    sendBody: (bodyId, text, kind) => transport.enqueueBody(bodyId, text, kind),
    logConsole: (call) => {
      if (transport.acceptsEvents()) emit(consoleEvent(call));
    },
  });
  if (config.inspector?.enabled) withInspector.add(logger);
  instances.set(key, logger);
  return logger;
}

// The event of one console call; its tags carry the call site of the app's own code.
function consoleEvent(call: { name: string; level: LogLevel; payload: JsonValue[] }) {
  return {
    channel: CONSOLE_CAPTURE_CHANNEL,
    name: call.name.slice(0, 512) || 'event',
    kind: 'log' as const,
    level: call.level,
    payload: call.payload,
    tags: safeTags(callsiteTag()),
  };
}
