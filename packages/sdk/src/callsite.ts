import { CALLSITE_TAG, encodeCallsite } from '../../protocol/src/callsite';
import type { CallsiteFrame } from '../../protocol/src/callsite';

const MAX_FRAMES = 9;

// The call site of the current log call as a tag, or nothing when the engine gives no stack.
// A handful of the first frames belong to the SDK itself; the desktop skips library frames.
export function callsiteTag(): Record<string, string> {
  try {
    const stack = new Error().stack;
    if (typeof stack !== 'string') return {};
    const frames: CallsiteFrame[] = [];
    for (const line of stack.split('\n').slice(1)) {
      const match = /(\S+?):(\d+):(\d+)\)?$/.exec(line.trim());
      if (!match?.[1]) continue;
      // V8 "at fn (url:1:2)" and JavaScriptCore "fn@url:1:2".
      const file = match[1].replace(/^\(/, '').replace(/^.*@(?=https?:|file:|\/)/, '');
      frames.push({ file, line: Number(match[2]), column: Number(match[3]) });
      if (frames.length >= MAX_FRAMES) break;
    }
    const value = encodeCallsite(frames);
    return value ? { [CALLSITE_TAG]: value } : {};
  } catch {
    return {};
  }
}
