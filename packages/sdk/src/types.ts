import type { InspectorProvider } from '../../protocol/src/inspector-provider';
import type { RenderProvider } from '../../protocol/src/renders-provider';
import type { PluginCapability } from '../../protocol/src/plugin-channels';
import type { LogLevel, RuntimeMetadata } from '../../protocol/src/wire';

export type { JsonValue, LogLevel, RuntimeMetadata } from '../../protocol/src/wire';
export type ConnectionState = 'disabled' | 'connecting' | 'connected' | 'disconnected';

// What an SDK entry point connects with: `@bkbdev/core/register` builds it from the project's
// bkb.config.json (the block of the platform the app runs on). Pass it as `config` only when
// the plugin cannot find the file.
export interface BkbConfig {
  projectId: string;
  token: string;
  app: { id: string; name?: string; version?: string };
  metro?: { port?: number };
  // Only to reach BKB somewhere other than ws://127.0.0.1:8347, for example over the LAN.
  connection?: { endpoint?: string };
}

// A plugin's source of events. The logger sends every event the provider produces on the
// plugin's reserved channel and tells BKB, in its hello message, that the plugin is active.
export interface PluginProvider {
  capability: PluginCapability;
  instanceId: string;
  subscribe: (listener: (event: unknown) => void) => () => void;
  // Answers a request from BKB with a result that fits one frame, or a promise of one; a provider
  // without it takes no requests. Whatever it throws or rejects with is reported as a refusal.
  handleCommand?: (command: unknown) => unknown;
  // How many events the plugin kept for BKB and then lost before the logger took them.
  droppedCount?: () => number;
}

// Settings that sit beside the configuration.
export interface LoggerExtras {
  pluginProviders?: PluginProvider[];
  inspector?: InspectorProvider;
  renders?: RenderProvider;
  reload?: () => void;
  runtimeMetadata?: RuntimeMetadata;
  // scheme://host:port the app loaded its bundle from; see readBundleOrigin.
  bundleOrigin?: string;
  tags?: Record<string, string>;
}

// Every SDK entry point that connects takes these: nothing is needed when the project's
// bkb.config.json is injected by `@bkbdev/core/register`. `enabled` defaults to true.
export interface ConnectionOptions {
  config?: BkbConfig;
  enabled?: boolean;
}

export type LoggerOptions = ConnectionOptions & LoggerExtras;

// The resolved settings the transports use.
export interface LoggerConfig {
  enabled: boolean;
  pluginProviders?: PluginProvider[];
  inspector?: InspectorProvider;
  renders?: RenderProvider;
  reload?: () => void;
  runtimeMetadata?: RuntimeMetadata;
  bundleOrigin?: string;
  projectId: string;
  connection: { endpoint: string; token: string };
  app: { id: string; name?: string; version?: string };
  tags?: Record<string, string>;
}

export interface LogOptions {
  level?: LogLevel;
  tags?: Record<string, string>;
  correlationId?: string;
}

export interface Span {
  readonly id: string;
  end(data?: unknown): void;
  fail(error: unknown): void;
}

export interface LogChannel {
  log(name: string, data?: unknown, options?: LogOptions): void;
  table(name: string, rows: ReadonlyArray<Record<string, unknown>>, options?: LogOptions): void;
  startSpan(name: string, data?: unknown, options?: LogOptions): Span;
}

export interface Logger extends LogChannel {
  channel(name: string): LogChannel;
  getConnectionState(): ConnectionState;
  getDroppedEventCount(): number;
  disconnect(): void;
}

export function createId(): string {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}
