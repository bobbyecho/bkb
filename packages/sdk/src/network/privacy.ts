import { utf8Bytes } from '../environment';
import { createId } from '../types';
import { ownValue, property } from './property';
import {
  NETWORK_HEADER_NAME_MAX,
  NETWORK_HEADER_VALUE_MAX,
  NETWORK_MAX_HEADERS,
  NETWORK_PREVIEW_BYTES,
} from '../../../protocol/src/network-provider';
import type { NetworkBody } from '../../../protocol/src/network-provider';

// The full text behind each captured body. The reporter sends it to the agent when the event
// carries only a preview; entries go away with the body objects.
const fullTexts = new WeakMap<NetworkBody, string>();

export function omitted(reason: string): NetworkBody {
  return { state: 'omitted', reason };
}

// The longest start of `text` that fits in `maxBytes` UTF-8 bytes, without splitting a
// surrogate pair.
export function textPrefix(text: string, maxBytes: number): string {
  let bytes = 0;
  let index = 0;
  while (index < text.length) {
    const code = text.charCodeAt(index);
    const next = text.charCodeAt(index + 1);
    const pair = code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff;
    const width = code < 128 ? 1 : code < 2048 ? 2 : pair ? 4 : 3;
    if (bytes + width > maxBytes) break;
    bytes += width;
    index += pair ? 2 : 1;
  }
  return text.slice(0, index);
}

// A string body as text: the first 32 KB as the preview, its full size, and an id under which
// the full text is sent when the preview is shorter. The app's text is not parsed here.
export function bodyPreview(value: unknown): NetworkBody {
  if (value === undefined || value === null) return omitted('No body');
  if (typeof value !== 'string') return omitted('Binary, stream or unsupported body');
  const preview = textPrefix(value, NETWORK_PREVIEW_BYTES);
  const truncated = preview.length < value.length;
  const body: NetworkBody = {
    state: 'captured',
    reason: truncated ? 'Preview of the first 32 KB' : 'Text',
    value: preview,
    size: utf8Bytes(value),
    truncated,
    ...(truncated ? { bodyId: createId() } : {}),
  };
  fullTexts.set(body, value);
  return body;
}

export function fullBodyText(body: NetworkBody | undefined): string | undefined {
  return body ? fullTexts.get(body) : undefined;
}

export function headerPreview(input: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  let count = 0;
  const add = (value: unknown, key: unknown): void => {
    if (typeof key !== 'string' || typeof value !== 'string' || ++count > NETWORK_MAX_HEADERS)
      return;
    const name = key.slice(0, NETWORK_HEADER_NAME_MAX).toLowerCase();
    if (['__proto__', 'constructor', 'prototype'].indexOf(name) >= 0) return;
    result[name] = value.slice(0, NETWORK_HEADER_VALUE_MAX);
  };
  try {
    if (Array.isArray(input)) {
      for (const pair of input.slice(0, NETWORK_MAX_HEADERS))
        if (Array.isArray(pair)) add(ownValue(pair, '1'), ownValue(pair, '0'));
    } else if (input && typeof input === 'object') {
      const forEach = property(input, 'forEach');
      if (typeof forEach === 'function') Reflect.apply(forEach, input, [add]);
      else
        for (const key of Object.keys(input).slice(0, NETWORK_MAX_HEADERS))
          add(ownValue(input, key), key);
    }
  } catch {
    return result;
  }
  return result;
}
export function xhrHeaders(xhr: unknown): Record<string, string> {
  try {
    const read = property(xhr, 'getAllResponseHeaders');
    const raw: unknown = typeof read === 'function' ? Reflect.apply(read, xhr, []) : '';
    if (typeof raw !== 'string') return {};
    return headerPreview(
      raw
        .slice(0, 8192)
        .split(/\r?\n/)
        .slice(0, NETWORK_MAX_HEADERS)
        .map((line) => {
          const separator = line.indexOf(':');
          return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
        }),
    );
  } catch {
    return {};
  }
}
