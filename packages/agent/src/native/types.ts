import type { LogLevel } from '@bkb/protocol';
// `timeoutMs` replaces the short default for a command that is slow by nature, such as the
// cold start of an app.
export type RunNative = (
  command: string,
  args: string[],
  signal?: AbortSignal,
  timeoutMs?: number,
) => Promise<string>;
export interface NativeRecord {
  timestamp: number;
  pid: number;
  tag: string;
  message: string;
  level: LogLevel;
}
