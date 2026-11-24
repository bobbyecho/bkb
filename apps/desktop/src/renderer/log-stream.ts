import type { LogEvent } from '@bkb/protocol';

export interface LogQuery {
  text: string;
  level?: string;
  source?: string;
  channel?: string;
  file?: string;
}

const TOKEN = /(?:^|\s)(level|source|channel|file):(\S+)/g;

// Splits "level:error source:metro failed fetch" into tokens and remaining free text.
export function parseLogQuery(query: string): LogQuery {
  const parsed: LogQuery = { text: '' };
  for (const match of query.matchAll(TOKEN)) {
    const key = match[1] as 'level' | 'source' | 'channel' | 'file';
    parsed[key] = (match[2] ?? '').toLowerCase();
  }
  parsed.text = query.replace(TOKEN, ' ').trim().toLowerCase();
  return parsed;
}

export function matchesLogQuery(event: LogEvent, query: LogQuery): boolean {
  if (query.level && !event.level.startsWith(query.level)) return false;
  if (query.source && event.source !== query.source) return false;
  if (query.channel && event.channel.toLowerCase() !== query.channel) return false;
  const searchable = `${event.name} ${event.channel} ${JSON.stringify(event.payload)}`;
  if (query.file && !searchable.toLowerCase().includes(query.file)) return false;
  return !query.text || searchable.toLowerCase().includes(query.text);
}

// Spelled out wherever a level is shown, in the list and in the detail.
export const LOG_LEVEL_LABEL = {
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARNING',
  error: 'ERROR',
} as const;

export interface LogItem {
  event: LogEvent;
  count: number;
  gapMs: number;
}

const GAP_MS = 5000;

// Collapses consecutive events with identical level, source, channel, name and payload.
// Grouping is presentation only; the newest event of a run represents it.
export function groupLogItems(events: LogEvent[]): LogItem[] {
  const items: LogItem[] = [];
  let previous: LogEvent | undefined;
  for (const event of events) {
    const last = items.at(-1);
    if (last && previous && sameContent(previous, event)) {
      last.event = event;
      last.count += 1;
    } else {
      const gapMs = previous ? event.timestamp - previous.timestamp : 0;
      items.push({ event, count: 1, gapMs: gapMs > GAP_MS ? gapMs : 0 });
    }
    previous = event;
  }
  return items;
}

function sameContent(left: LogEvent, right: LogEvent): boolean {
  return (
    left.level === right.level &&
    left.source === right.source &&
    left.channel === right.channel &&
    left.name === right.name &&
    left.kind === right.kind &&
    JSON.stringify(left.payload) === JSON.stringify(right.payload)
  );
}

// One-line payload summary for the row; the detail pane shows the full value.
export function payloadPreview(payload: unknown, limit = 120): string {
  // The SDK serialises an absent payload as the '[undefined]' marker.
  if (payload === undefined || payload === null || payload === '[undefined]') return '';
  if (typeof payload !== 'object')
    return clip(typeof payload === 'string' ? payload : JSON.stringify(payload), limit);
  if (Array.isArray(payload)) return clip(`Array(${payload.length})`, limit);
  const entries = Object.entries(payload as Record<string, unknown>).map(
    ([key, value]) => `${key}: ${previewValue(value)}`,
  );
  return entries.length ? clip(`{ ${entries.join(', ')} }`, limit) : '';
}

function previewValue(value: unknown): string {
  if (Array.isArray(value)) return `Array(${value.length})`;
  if (value && typeof value === 'object') return '{…}';
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

function clip(text: string, limit: number): string {
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text;
}

export function formatLogTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number, size = 2): string => String(value).padStart(size, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

export function formatGap(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  return seconds < 60 ? `${seconds} s later` : `${Math.round(seconds / 60)} min later`;
}

export interface AnsiSegment {
  text: string;
  tone?: string;
  bold?: boolean;
}

const ANSI_TONES: Record<number, string> = {
  31: 'danger',
  91: 'danger',
  32: 'success',
  92: 'success',
  33: 'warning',
  93: 'warning',
  34: 'info',
  94: 'info',
  36: 'info',
  96: 'info',
  90: 'muted',
};
const ANSI = new RegExp(String.fromCharCode(27) + '\\[([0-9;]*)m', 'g');

// Converts SGR colour codes from Metro output into tone segments; other codes are dropped.
export function parseAnsi(text: string): AnsiSegment[] {
  const segments: AnsiSegment[] = [];
  let state: Omit<AnsiSegment, 'text'> = {};
  let index = 0;
  for (const match of text.matchAll(ANSI)) {
    if (match.index > index) segments.push({ ...state, text: text.slice(index, match.index) });
    state = applyAnsi(state, (match[1] || '0').split(';').map(Number));
    index = match.index + match[0].length;
  }
  if (index < text.length) segments.push({ ...state, text: text.slice(index) });
  return segments;
}

function applyAnsi(state: Omit<AnsiSegment, 'text'>, codes: number[]): Omit<AnsiSegment, 'text'> {
  let next = { ...state };
  for (const code of codes) {
    if (code === 0) next = {};
    else if (code === 1) next.bold = true;
    else if (code === 22) delete next.bold;
    else if (code === 39) delete next.tone;
    else if (ANSI_TONES[code]) next.tone = ANSI_TONES[code];
  }
  return next;
}
