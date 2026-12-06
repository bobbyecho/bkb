import { NETWORK_ERROR_MAX } from '../../../protocol/src/network-provider';
import type { NetworkRequestInfo } from '../../../protocol/src/network-provider';
import { bodyPreview, headerPreview } from './privacy';
import { property, ownValue } from './property';
export { property, ownValue } from './property';
function brandedValue(target: object, kind: string, input: unknown, field: string): unknown {
  const direct = ownValue(input, field);
  if (direct !== undefined) return direct;
  const prototype = property(property(target, kind), 'prototype');
  if (!prototype || typeof prototype !== 'object') return;
  const getter = property(Object.getOwnPropertyDescriptor(prototype, field), 'get');
  if (typeof getter === 'function')
    try {
      return Reflect.apply(getter, input, []) as unknown;
    } catch {
      return undefined;
    }
  return undefined;
}
// The request as the app made it: the full URL (query, fragment and credentials included; this
// is development data), cut to 2,048 characters.
export function requestInfo(method: unknown, url: unknown): NetworkRequestInfo {
  return {
    method: typeof method === 'string' ? method.slice(0, 32).toUpperCase() : 'GET',
    url: typeof url === 'string' ? url.slice(0, 2048) : '[unavailable]',
  };
}
export function fetchInfo(
  target: object,
  args: unknown[],
): { info: NetworkRequestInfo; signal: unknown } {
  try {
    const input: unknown = args[0];
    const url =
      typeof input === 'string'
        ? input
        : (brandedValue(target, 'Request', input, 'url') ??
          brandedValue(target, 'URL', input, 'href'));
    const info = requestInfo(
      ownValue(args[1], 'method') ?? brandedValue(target, 'Request', input, 'method'),
      url,
    );
    info.request = {
      headers: headerPreview(
        ownValue(args[1], 'headers') ?? brandedValue(target, 'Request', input, 'headers'),
      ),
      body: bodyPreview(ownValue(args[1], 'body') ?? ownValue(input, '_bodyInit')),
    };
    return {
      info,
      signal: ownValue(args[1], 'signal') ?? brandedValue(target, 'Request', input, 'signal'),
    };
  } catch {
    return { info: requestInfo(undefined, undefined), signal: undefined };
  }
}
export function responseStatus(response: unknown): number | undefined {
  try {
    const status = property(response, 'status');
    return typeof status === 'number' && Number.isInteger(status) && status >= 0 && status <= 599
      ? status
      : undefined;
  } catch {
    return;
  }
}
export function aborted(error: unknown, signal: unknown): boolean {
  try {
    return property(error, 'name') === 'AbortError' || property(signal, 'aborted') === true;
  } catch {
    return false;
  }
}
// The failure message of a thrown value or a rejected promise (`Network request failed`), cut to
// NETWORK_ERROR_MAX characters; undefined when there is none.
export function failureMessage(error: unknown): string | undefined {
  try {
    const message = typeof error === 'string' ? error : property(error, 'message');
    return typeof message === 'string' && message.trim()
      ? message.trim().slice(0, NETWORK_ERROR_MAX)
      : undefined;
  } catch {
    return;
  }
}
