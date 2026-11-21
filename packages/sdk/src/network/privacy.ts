import { serialize } from '../serialize';
import { utf8Bytes } from '../environment';
import { ownValue, property } from './property';
import type { NetworkBody } from '../../../protocol/src/network-provider';
export const bodyLimit = 2048;
const sensitive = /authorization|cookie|password|passwd|secret|token|api[-_]?key|credential/i;
export function omitted(reason: string): NetworkBody {
  return { state: 'omitted', reason };
}
export function bodyPreview(value: unknown): NetworkBody {
  if (value === undefined || value === null) return omitted('No body');
  if (typeof value !== 'string') return omitted('Binary, stream or unsupported body');
  if (value.length > bodyLimit || utf8Bytes(value) > bodyLimit)
    return omitted('Body exceeds 2 KiB');
  try {
    const parsed: unknown = JSON.parse(value);
    return {
      state: 'captured',
      reason: 'Bounded JSON; sensitive keys redacted',
      value: serialize(parsed),
    };
  } catch {
    return {
      state: 'captured',
      reason: 'Bounded text; credential patterns redacted',
      value:
        /\b(?:Bearer|Basic)\s+\S+|(?:password|secret|token|cookie|api[-_]?key|authorization)["']?\s*[=:]/i.test(
          value,
        )
          ? '[redacted]'
          : value,
    };
  }
}
export function headerPreview(input: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  let count = 0;
  const add = (value: unknown, key: unknown): void => {
    if (typeof key !== 'string' || typeof value !== 'string' || ++count > 16) return;
    const name = key.slice(0, 128).toLowerCase();
    if (['__proto__', 'constructor', 'prototype'].indexOf(name) >= 0) return;
    result[name] = sensitive.test(name) ? '[redacted]' : value.slice(0, 256);
  };
  try {
    if (Array.isArray(input)) {
      for (const pair of input.slice(0, 16))
        if (Array.isArray(pair)) add(ownValue(pair, '1'), ownValue(pair, '0'));
    } else if (input && typeof input === 'object') {
      const forEach = property(input, 'forEach');
      if (typeof forEach === 'function') Reflect.apply(forEach, input, [add]);
      else for (const key of Object.keys(input).slice(0, 16)) add(ownValue(input, key), key);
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
        .slice(0, 16)
        .map((line) => {
          const separator = line.indexOf(':');
          return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
        }),
    );
  } catch {
    return {};
  }
}
