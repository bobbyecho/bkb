import { CONSOLE_CAPTURE_CHANNEL } from '@bkb/protocol';
import { LOG_VALUE_LOAD_BYTES, LOG_VALUE_MARKER, isLogValuePreview } from '@bkb/protocol';
import type { JsonValue, LogEvent, LogValuePreview } from '@bkb/protocol';
import { formatBinaryBytes, utf8Size } from './network-body';

// What the app wrote in one console call, argument by argument, the way a console prints it.
export interface ConsoleArgument {
  // Position in the call, from 1.
  position: number;
  kind: 'Text' | 'JSON' | 'Value';
  text: string;
  size: string;
  // Set while only the start of the value is known (its full size is in `size`).
  cut?: LogValuePreview;
}

const SOURCE_LABEL = { runtime: 'JS runtime', metro: 'Metro', native: 'Native' } as const;

// The labels of the Source filter, which picks one kind of source.
export const SOURCE_KIND_LABEL: Record<string, string> = {
  sdk: 'SDK',
  runtime: 'JS runtime',
  metro: 'Metro',
  native: 'Native',
};

// The Channel filter names the SDK console capture like the Source column does.
export function channelLabel(channel: string): string {
  return channel === CONSOLE_CAPTURE_CHANNEL ? 'App console' : channel;
}

// One label for where a log came from: the list column, the detail and the filter use it.
export function sourceLabel(event: Pick<LogEvent, 'source' | 'channel'>): string {
  if (event.source === 'sdk')
    return event.channel === CONSOLE_CAPTURE_CHANNEL ? 'App console' : event.channel;
  return SOURCE_LABEL[event.source];
}

// The SDK's console capture and the JS runtime both send the call's arguments as an array.
export function isConsoleCall(event: LogEvent): event is LogEvent & { payload: JsonValue[] } {
  return (
    event.channel === CONSOLE_CAPTURE_CHANNEL &&
    (event.source === 'sdk' || event.source === 'runtime') &&
    event.kind === 'log' &&
    Array.isArray(event.payload)
  );
}

// A string that is one complete JSON object or array is shown pretty printed, like an object.
function parseJsonText(text: string): JsonValue | undefined {
  const trimmed = text.trim();
  if (!/^[[{]/.test(trimmed)) return undefined;
  try {
    return JSON.parse(trimmed) as JsonValue;
  } catch {
    return undefined;
  }
}

// Where the full text of a cut argument stands: not asked for yet or being read, no longer kept
// in the agent, or larger than the detail loads by itself.
export type FullValueState = 'loading' | 'gone' | 'failed' | 'large';

function describeText(text: string, position: number, size?: number): ConsoleArgument {
  const parsed = parseJsonText(text);
  const shown = parsed === undefined ? text : JSON.stringify(parsed, null, 2);
  return {
    position,
    kind: parsed === undefined ? 'Text' : 'JSON',
    text: shown,
    size: formatBinaryBytes(size ?? utf8Size(shown)),
  };
}

function describeArgument(
  value: JsonValue,
  position: number,
  full: ReadonlyMap<string, string>,
): ConsoleArgument {
  if (isLogValuePreview(value)) {
    const text = full.get(value.bodyId);
    if (text !== undefined) return describeText(text, position, value.size);
    // Only the start of the value is known: shown as it came, as JSON when it can be read.
    const parsed = parseJsonText(value.preview);
    return {
      position,
      kind: value[LOG_VALUE_MARKER] === 'json' || parsed !== undefined ? 'JSON' : 'Text',
      text: parsed === undefined ? value.preview : JSON.stringify(parsed, null, 2),
      size: formatBinaryBytes(value.size),
      cut: value,
    };
  }
  if (typeof value === 'string') return describeText(value, position);
  if (value !== null && typeof value === 'object') {
    const text = JSON.stringify(value, null, 2);
    return { position, kind: 'JSON', text, size: formatBinaryBytes(utf8Size(text)) };
  }
  const text = String(value);
  return { position, kind: 'Value', text, size: formatBinaryBytes(utf8Size(text)) };
}

// `full` holds the full texts read so far, by the id the event's previews carry.
export function consoleArguments(
  payload: JsonValue[],
  full: ReadonlyMap<string, string> = new Map(),
): ConsoleArgument[] {
  return payload.map((value, index) => describeArgument(value, index + 1, full));
}

// The cut arguments the detail loads by itself: the ones up to LOG_VALUE_LOAD_BYTES.
export function loadsByItself(value: LogValuePreview): boolean {
  return value.size <= LOG_VALUE_LOAD_BYTES;
}

export function valuesToLoad(payload: JsonValue[]): LogValuePreview[] {
  const values: LogValuePreview[] = [];
  for (const value of payload)
    if (isLogValuePreview(value) && loadsByItself(value)) values.push(value);
  return values;
}

// The one-line notice under a cut argument, in the wording Network uses for its bodies.
export function cutNotice(
  argument: ConsoleArgument,
  state: FullValueState,
  reason = '',
): string | undefined {
  if (!argument.cut) return undefined;
  const start = `Showing the first ${formatBinaryBytes(utf8Size(argument.cut.preview))} of ${argument.size}.`;
  if (state === 'loading') return `Loading the full value. ${start}`;
  if (state === 'gone')
    return `The full value is no longer kept (evicted or the app reloaded). ${start}`;
  if (state === 'failed')
    return `Could not load the full value${reason ? ': ' + reason : '.'} ${start}`;
  return `${start} Copy argument ${argument.position} copies all.`;
}

// The text the detail shows, which Copy logs copies: the arguments joined like a console
// prints them, a space between them.
export function consoleText(
  payload: JsonValue[],
  full: ReadonlyMap<string, string> = new Map(),
): string {
  return consoleArguments(payload, full)
    .map((argument) => argument.text)
    .join(' ');
}

const PREVIEW_LIMIT = 200;

function clipText(text: string): string {
  return text.length > PREVIEW_LIMIT ? text.slice(0, PREVIEW_LIMIT - 1) + '…' : text;
}

function compactValue(value: JsonValue): string {
  if (isLogValuePreview(value)) return value.preview;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

// The list row: the first line of the message, then the other arguments on one line. Text after
// the first line break counts as "the rest", so a stack or a multi-line message stays one row.
export function consoleRowText(payload: JsonValue[]): { message: string; preview: string } {
  const [first, ...rest] = payload;
  const lines = (first === undefined ? '' : compactValue(first)).split('\n');
  const tail = [lines.slice(1).join(' ').trim(), ...rest.map(compactValue)].filter(Boolean);
  return { message: lines[0] ?? '', preview: clipText(tail.join(' ')) };
}
