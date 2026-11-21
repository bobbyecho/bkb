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
export function requestInfo(method: unknown, url: unknown): NetworkRequestInfo {
  let safeUrl = '[unavailable]';
  if (typeof url === 'string') {
    const value = url.slice(0, 4096).split(/[?#]/)[0] ?? '';
    safeUrl =
      /^[a-z][a-z\d+.-]*:/i.test(value) && !/^https?:/i.test(value)
        ? '[unsupported URL]'
        : value.replace(/^((?:https?:)?\/\/)[^/]*@/i, '$1').slice(0, 2048);
  }
  return {
    method: typeof method === 'string' ? method.slice(0, 32).toUpperCase() : 'GET',
    url: safeUrl,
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
