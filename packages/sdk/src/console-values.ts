import { utf8Bytes } from './environment';
import { serialize } from './serialize';
import { createId } from './types';
import type { JsonValue } from './types';
import { textPrefix } from './network/privacy';
import { NETWORK_EVENT_BYTES } from './network/full-bodies';
import { LOG_VALUE_MARKER, LOG_VALUE_PREVIEW_BYTES } from '../../protocol/src/log-values';
import type { LogValuePreview } from '../../protocol/src/log-values';

// A console call is sent whole: each argument keeps its full text, with no property, depth or
// length limit, only a ceiling of nodes that keeps one call from stalling the app. An argument
// whose text is longer than LOG_VALUE_PREVIEW_BYTES (4 KB, so a typical call with a few
// arguments stays far under the 56,000-byte event limit) is shown in the event by a preview, and
// its full text goes to the agent once.
const MAX_NODES = 1_000_000;

export interface LogValueText {
  bodyId: string;
  text: string;
}

interface Budget {
  nodes: number;
}

interface ArgumentPart {
  // What the event carries when the argument is not cut.
  whole: JsonValue;
  // The argument's full text (the string itself, or the compact JSON of an object); undefined
  // for values that are always sent as they are (numbers, booleans, undefined, ...).
  text: string | undefined;
  kind: 'string' | 'json';
  // Bytes of the text the event may carry; the text is cut when it is longer.
  limit: number;
  size: number;
  bodyId: string;
}

// The value as JSON without the serializer's limits: circular references and unreadable
// properties become markers, and Errors read as name, message and stack.
function toJson(value: unknown, ancestors: Set<object>, budget: Budget): JsonValue {
  if (--budget.nodes < 0) return '[size limit]';
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (value === undefined) return '[undefined]';
  if (typeof value === 'bigint' || typeof value === 'symbol') return String(value);
  if (typeof value !== 'object') return `[${typeof value}]`;
  if (ancestors.has(value)) return '[circular]';
  ancestors.add(value);
  try {
    return objectToJson(value, ancestors, budget);
  } finally {
    ancestors.delete(value);
  }
}

function objectToJson(value: object, ancestors: Set<object>, budget: Budget): JsonValue {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value instanceof Error) {
    const error = {
      name: errorField(value, 'name') || 'Error',
      message: errorField(value, 'message'),
      stack: errorField(value, 'stack'),
    };
    return toJson(error, ancestors, budget);
  }
  if (Array.isArray(value)) {
    const items: JsonValue[] = [];
    for (let index = 0; index < value.length; index++)
      items.push(member(value, String(index), ancestors, budget));
    return items;
  }
  const result: { [key: string]: JsonValue } = {};
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    result[key] = member(value, key, ancestors, budget);
  }
  return result;
}

function member(owner: object, key: string, ancestors: Set<object>, budget: Budget): JsonValue {
  const descriptor = Object.getOwnPropertyDescriptor(owner, key);
  return descriptor && 'value' in descriptor
    ? toJson(descriptor.value, ancestors, budget)
    : '[unavailable]';
}

function errorField(value: Error, key: string): string {
  const descriptor =
    Object.getOwnPropertyDescriptor(value, key) ??
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(value), key);
  const found: unknown = descriptor && 'value' in descriptor ? descriptor.value : '';
  return typeof found === 'string' ? found : '';
}

function describeArgument(argument: unknown): ArgumentPart {
  const base = { limit: LOG_VALUE_PREVIEW_BYTES, bodyId: createId() };
  if (typeof argument === 'string')
    return { ...base, whole: argument, text: argument, kind: 'string', size: utf8Bytes(argument) };
  if (argument !== null && typeof argument === 'object') {
    try {
      const whole = toJson(argument, new Set(), { nodes: MAX_NODES });
      const text = JSON.stringify(whole);
      return { ...base, whole, text, kind: 'json', size: utf8Bytes(text) };
    } catch {
      /* Nested too deeply or unreadable: the serializer's bounded copy is sent instead. */
    }
  }
  return { ...base, whole: serialize(argument), text: undefined, kind: 'string', size: 0 };
}

function isCut(part: ArgumentPart): boolean {
  return part.text !== undefined && part.size > part.limit;
}

function shown(part: ArgumentPart): JsonValue {
  if (part.text === undefined || !isCut(part)) return part.whole;
  const preview: LogValuePreview = {
    [LOG_VALUE_MARKER]: part.kind,
    preview: textPrefix(part.text, part.limit),
    size: part.size,
    bodyId: part.bodyId,
  };
  return preview as unknown as JsonValue;
}

function carried(part: ArgumentPart): number {
  return Math.min(part.size, part.limit);
}

// Halves the preview of the argument carrying the most text; false when none is left to cut.
function shortenLongest(parts: ArgumentPart[]): boolean {
  let longest: ArgumentPart | undefined;
  for (const part of parts) {
    if (part.text === undefined || carried(part) === 0) continue;
    if (!longest || carried(part) > carried(longest)) longest = part;
  }
  if (!longest) return false;
  longest.limit = Math.floor(carried(longest) / 2);
  return true;
}

// The arguments as the event carries them, and the full texts that must follow it. The previews
// shrink until the whole payload fits one event, the way Network events are fitted.
export function prepareConsoleCall(
  args: unknown[],
  limitBytes = NETWORK_EVENT_BYTES,
): { payload: JsonValue[]; bodies: LogValueText[] } {
  const parts = args.map(describeArgument);
  const payload = (): JsonValue[] => parts.map(shown);
  while (utf8Bytes(JSON.stringify(payload())) > limitBytes) if (!shortenLongest(parts)) break;
  const bodies: LogValueText[] = [];
  for (const part of parts)
    if (part.text !== undefined && isCut(part))
      bodies.push({ bodyId: part.bodyId, text: part.text });
  return { payload: payload(), bodies };
}
