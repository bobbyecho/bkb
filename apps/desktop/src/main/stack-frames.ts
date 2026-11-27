import { CALLSITE_TAG, decodeCallsite } from '../../../../packages/protocol/src/callsite';
import type { JsonValue } from '@bkb/protocol';
export interface StackFrame {
  file: string;
  line: number;
  column: number;
}
export function stackFrames(payload: JsonValue): StackFrame[] {
  const frames: StackFrame[] = [];
  const seen = new Set<string>();
  const visit = (value: JsonValue, depth: number): void => {
    if (depth > 6 || frames.length >= 10) return;
    if (typeof value === 'string') {
      for (const line of value.slice(0, 65536).split('\n').slice(0, 100)) {
        const frame = parseFrame(line);
        if (!frame || frames.length >= 10) continue;
        const key = JSON.stringify(frame);
        if (!seen.has(key)) {
          seen.add(key);
          frames.push(frame);
        }
      }
    } else if (Array.isArray(value)) value.slice(0, 100).forEach((item) => visit(item, depth + 1));
    else if (value && typeof value === 'object')
      for (const [key, item] of Object.entries(value).slice(0, 50))
        if (['stack', 'description', 'text', 'message'].includes(key) || typeof item === 'object')
          visit(item, depth + 1);
  };
  visit(payload, 0);
  return frames;
}
function parseFrame(line: string): StackFrame | undefined {
  let location = line.trim().replace(/^at\s+/, '');
  const at = location.indexOf('@');
  if (at > 0 && !/[\\/]/.test(location.slice(0, at)) && !location.slice(0, at).includes('('))
    location = location.slice(at + 1);
  const opening = location.indexOf('(');
  const startsWithPath =
    /^(?:https?:\/\/|file:\/\/|\/|\.\.?\/|[a-z]:[\\/]|[a-z0-9_.@-]+[\\/])/i.test(location);
  if (!startsWithPath && opening >= 0) location = location.slice(opening + 1).replace(/\)$/, '');

  const bytecode = location.startsWith('address at ');
  location = location.replace(/^address at\s+/, '');
  const match = /^(.*):(\d+):(\d+)$/.exec(location);
  if (!match?.[1] || !/\.(?:[cm]?[jt]sx?|bundle)(?:\?|\/\/&|:|$)/.test(match[1])) return;
  const lineNumber = Number(match[2]);
  const column = Number(match[3]);
  if (
    lineNumber < 1 ||
    (bytecode ? column < 0 : column < 1) ||
    lineNumber > 10000000 ||
    column >= 10000000
  )
    return;
  return { file: match[1], line: lineNumber, column: bytecode ? column + 1 : column };
}

// The frames the SDK recorded at the log call, from the event's tags.
export function callsiteFrames(tags: Record<string, string> | undefined): StackFrame[] {
  return decodeCallsite(tags?.[CALLSITE_TAG]);
}

// Frames inside a dependency (the SDK, React Native, other packages) are not where the app
// defined the log.
export function isLibraryPath(path: string): boolean {
  return /[\\/]node_modules[\\/]|[\\/]@bkbdev[\\/]core[\\/]/.test(path);
}
