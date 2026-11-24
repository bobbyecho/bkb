// Where in the app a log call was made. The SDK adds a few stack frames to each event as one
// short tag, and the desktop resolves them to source (Jump to code). Frames are grouped by
// file: `file>line:col,line:col;otherfile>line:col`, which keeps it under the tag size limit.
export const CALLSITE_TAG = 'bkb.stack';
const TAG_LIMIT = 500;

export interface CallsiteFrame {
  file: string;
  line: number;
  column: number;
}

export function encodeCallsite(frames: CallsiteFrame[]): string | undefined {
  let text = '';
  let current = '';
  for (const frame of frames) {
    const place = `${frame.line}:${frame.column}`;
    const next =
      frame.file === current
        ? text + ',' + place
        : text + (text ? ';' : '') + frame.file + '>' + place;
    if (next.length > TAG_LIMIT) break;
    text = next;
    current = frame.file;
  }
  return text || undefined;
}

export function decodeCallsite(value: string | undefined): CallsiteFrame[] {
  const frames: CallsiteFrame[] = [];
  for (const run of (value ?? '').slice(0, 2048).split(';')) {
    const split = run.lastIndexOf('>');
    if (split < 1) continue;
    const file = run.slice(0, split);
    for (const place of run.slice(split + 1).split(',')) {
      const [line = 0, column = 0] = place.split(':').map(Number);
      if (Number.isInteger(line) && Number.isInteger(column) && line > 0 && column > 0)
        frames.push({ file, line, column });
    }
  }
  return frames.slice(0, 10);
}
