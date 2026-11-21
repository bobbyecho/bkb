import { property, ownValue, requestInfo } from './metadata';
import { bodyPreview, headerPreview, omitted, xhrHeaders } from './privacy';
import type { NetworkData } from '../../../protocol/src/network-provider';
export function responseData(value: unknown, xhr = false): NetworkData {
  try {
    const body = xhr ? property(value, 'responseText') : ownValue(value, '_bodyInit');
    return {
      headers: xhr ? xhrHeaders(value) : headerPreview(property(value, 'headers')),
      body: body === undefined ? omitted('Stream body is not read') : bodyPreview(body),
    };
  } catch {
    return { headers: {}, body: omitted('Binary or unavailable response') };
  }
}
export function responseLocation(value: unknown): { responseUrl: string; redirected: boolean } {
  try {
    return {
      responseUrl: requestInfo(undefined, property(value, 'url') ?? property(value, 'responseURL'))
        .url,
      redirected: property(value, 'redirected') === true,
    };
  } catch {
    return { responseUrl: '[unavailable]', redirected: false };
  }
}
