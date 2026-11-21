import type { LogLevel, NativeBinding } from '@bkb/protocol';
import type { NativeRecord } from './types';
const levels = new Map<string, LogLevel>([
  ['Default', 'info'],
  ['Info', 'info'],
  ['Debug', 'debug'],
  ['Error', 'error'],
  ['Fault', 'error'],
]);
export function parseSimulatorLog(line: string, binding: NativeBinding): NativeRecord | undefined {
  try {
    const value: unknown = JSON.parse(line);
    if (
      !value ||
      typeof value !== 'object' ||
      !('processID' in value) ||
      value.processID !== binding.pid ||
      !('eventMessage' in value) ||
      typeof value.eventMessage !== 'string' ||
      !('timestamp' in value) ||
      typeof value.timestamp !== 'string' ||
      !('messageType' in value) ||
      typeof value.messageType !== 'string'
    )
      return;
    if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[+-]\d{4}|Z)$/.test(value.timestamp))
      return;
    const timestamp = Date.parse(value.timestamp.replace(' ', 'T'));
    const level = levels.get(value.messageType);
    if (!Number.isFinite(timestamp) || !level) return;
    const javascript =
      'subsystem' in value &&
      value.subsystem === 'com.facebook.react.log' &&
      'category' in value &&
      value.category === 'javascript';
    return {
      timestamp,
      pid: binding.pid,
      level,
      tag: javascript ? 'ReactNativeJS' : 'Unified Logging',
      message: value.eventMessage.slice(0, 8192),
    };
  } catch {
    return;
  }
}
