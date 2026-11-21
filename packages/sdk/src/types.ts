import type { InspectorProvider } from '../../protocol/src/inspector-provider';
import type { RenderProvider } from '../../protocol/src/renders-provider';
import type { LogLevel, RuntimeMetadata } from '../../protocol/src/wire';

export type { JsonValue, LogLevel, RuntimeMetadata } from '../../protocol/src/wire';
export type ConnectionState = 'disabled' | 'connecting' | 'connected' | 'disconnected';

export interface LoggerConfig {
  enabled: boolean;
  inspector?: InspectorProvider;
  renders?: RenderProvider;
  reload?: () => void;
  runtimeMetadata?: RuntimeMetadata;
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
