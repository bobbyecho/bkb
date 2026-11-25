export const PROTOCOL_VERSION = 1;
export const MAX_FRAME_BYTES = 262144;
export const MAX_BATCH_EVENTS = 100;

export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type LogLevel = 'debug' | 'log' | 'info' | 'warn' | 'error';
export type EventKind = 'log' | 'table' | 'span-start' | 'span-end';

export interface SdkEvent {
  eventId: string;
  sequence: number;
  timestamp: number;
  channel: string;
  name: string;
  kind: EventKind;
  level: LogLevel;
  payload: JsonValue;
  tags: Record<string, string>;
  correlationId?: string | undefined;
  spanId?: string | undefined;
  durationMs?: number | undefined;
}

export interface SdkHello {
  sessionProtocol?: 1;
  capabilityVersion?: 1;
  runtimeMetadata?: RuntimeMetadata;
  bundleOrigin?: string;
  type: 'hello';
  protocolVersion: number;
  projectId: string;
  token: string;
  runtimeInstanceId: string;
  app: { id: string; name: string; version?: string };
}

export interface RuntimeMetadata {
  platform?: 'android' | 'ios' | 'unknown' | undefined;
  reactNativeVersion?: string | undefined;
  reactVersion?: string | undefined;
  engine?: 'hermes' | 'jsc' | 'v8' | 'unknown' | undefined;
  architecture?: 'paper' | 'fabric' | 'unknown' | undefined;
  build?: 'development' | 'production' | 'unknown' | undefined;
  workflow?: 'bare' | 'expo-development-build' | 'expo-go' | 'unknown' | undefined;
}
