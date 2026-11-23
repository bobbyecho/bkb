import type { NetworkEvent } from '../../../protocol/src/network-provider';

// Some JavaScript clients (for example Expo's fetch) send through the shared OkHttp client
// without React Native's request tag, so both layers report the same request. The JavaScript
// report has the bodies and wins: a native request is dropped when a JavaScript request with
// the same method and URL is in flight (or ended a moment ago) when the native one starts.
const GRACE_MS = 500;

export interface LayeredNetworkSink {
  javascript: (event: NetworkEvent) => void;
  native: (event: NetworkEvent) => void;
}

export function layeredNetworkSink(forward: (event: NetworkEvent) => void): LayeredNetworkSink {
  const open = new Map<string, number>(); // key -> JavaScript requests in flight or just ended
  const keyOf = (event: NetworkEvent): string => event.method + ' ' + event.url;
  const javascriptKeys = new Map<string, string>(); // requestId -> key
  const suppressed = new Set<string>(); // native requestIds
  const release = (key: string): void => {
    const count = (open.get(key) ?? 1) - 1;
    if (count > 0) open.set(key, count);
    else open.delete(key);
  };
  return {
    javascript(event) {
      if (event.phase === 'start') {
        const key = keyOf(event);
        javascriptKeys.set(event.requestId, key);
        open.set(key, (open.get(key) ?? 0) + 1);
      } else {
        const key = javascriptKeys.get(event.requestId);
        if (key !== undefined) {
          javascriptKeys.delete(event.requestId);
          setTimeout(() => release(key), GRACE_MS);
        }
      }
      forward(event);
    },
    native(event) {
      if (event.phase === 'start') {
        if ((open.get(keyOf(event)) ?? 0) > 0) {
          suppressed.add(event.requestId);
          return;
        }
      } else if (suppressed.delete(event.requestId)) {
        return;
      }
      forward(event);
    },
  };
}
