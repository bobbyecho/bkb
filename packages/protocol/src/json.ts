import { MAX_FRAME_BYTES } from './wire';

export function parseJsonFrame(frame: string): unknown {
  if (frame.length > MAX_FRAME_BYTES) throw new Error('Message exceeds the frame limit');
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (const character of frame) {
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quoted && character === '\\') {
      escaped = true;
      continue;
    }
    if (character === '"') {
      quoted = !quoted;
      continue;
    }
    if (quoted) continue;
    if (character === '{' || character === '[') depth++;
    if (character === '}' || character === ']') depth--;
    if (depth > 32) throw new Error('Message exceeds the nesting limit');
  }
  return JSON.parse(frame) as unknown;
}
