import type { LogLevel } from '@bkb/protocol';
export type RunNative = (command: string, args: string[], signal?: AbortSignal) => Promise<string>;
export interface NativeRecord {
  timestamp: number;
  pid: number;
  tag: string;
  message: string;
  level: LogLevel;
}
