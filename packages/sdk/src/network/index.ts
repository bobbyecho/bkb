import { loggingEnabled } from '../environment';
import { installFetch } from './fetch';
import { installXhr } from './xhr';
import { NetworkSession } from './session';
import { ownValue, property } from './metadata';
import { callable } from './patch';
import type { NetworkEvent } from '../../../protocol/src/network-provider';
export { createNetworkReporter, javascriptCoverage } from './reporter';
export type { NetworkCoverage } from './reporter';
export { installAndroidNetworkCapture } from './android';
export type { AndroidNetworkBridge, AndroidNetworkCaptureOptions } from './android';
export type { NetworkBody, NetworkData } from '../../../protocol/src/network-provider';
export type {
  ImageDetails,
  ImageLoad,
  NetworkEvent,
  NetworkOutcome,
  NetworkRequestInfo,
} from '../../../protocol/src/network-provider';
export interface NetworkCapture {
  readonly status: 'installed' | 'disabled' | 'unavailable';
  readonly coverage: { fetch: boolean; xhr: boolean };
  getDroppedEventCount(): number;
  dispose(): void;
}
export interface NetworkCaptureOptions {
  enabled?: boolean;
  onEvent: (event: NetworkEvent) => void;
  target?: object;
}
interface Owner {
  onEvent: (event: NetworkEvent) => void;
  handle: NetworkCapture;
  isActive: () => boolean;
}
declare const global: object | undefined;
const ownerKey = '__BKB_NETWORK_CAPTURE_V1__';
function empty(status: 'disabled' | 'unavailable'): NetworkCapture {
  return {
    status,
    coverage: { fetch: false, xhr: false },
    getDroppedEventCount: () => 0,
    dispose: () => undefined,
  };
}
function isOwner(value: unknown): value is Owner {
  return (
    callable(property(value, 'onEvent')) &&
    callable(property(value, 'isActive')) &&
    property(property(value, 'handle'), 'status') === 'installed' &&
    callable(property(property(value, 'handle'), 'dispose'))
  );
}
export function installNetworkCapture(options: NetworkCaptureOptions): NetworkCapture {
  if (!loggingEnabled(options.enabled ?? true)) return empty('disabled');
  const restorers: Array<() => void> = [];
  let session: NetworkSession | undefined;
  try {
    const target = options.target ?? (typeof global === 'undefined' ? undefined : global);
    if (!target) return empty('unavailable');
    const onEvent = options.onEvent;
    if (typeof onEvent !== 'function') return empty('unavailable');
    const capture = new NetworkSession(onEvent);
    session = capture;
    const existing = ownValue(target, ownerKey);
    if (existing !== undefined)
      return isOwner(existing) && existing.isActive() && existing.onEvent === onEvent
        ? existing.handle
        : empty('unavailable');
    let fetchRestore: (() => void) | undefined;
    let xhrRestore: (() => void) | undefined;
    try {
      fetchRestore = installFetch(target, capture);
    } catch {
      /* A locked fetch can leave XHR available. */
    }
    try {
      xhrRestore = installXhr(target, capture);
    } catch {
      /* A locked XHR can leave fetch available. */
    }
    if (fetchRestore) restorers.push(fetchRestore);
    if (xhrRestore) restorers.push(xhrRestore);
    if (!restorers.length) return empty('unavailable');
    const handle: NetworkCapture = {
      status: 'installed',
      coverage: { fetch: !!fetchRestore, xhr: !!xhrRestore },
      getDroppedEventCount: () => capture.dropped,
      dispose: () => {
        capture.dispose();
        for (const restore of restorers.reverse()) restore();
        try {
          if (ownValue(target, ownerKey) === owner) Reflect.deleteProperty(target, ownerKey);
        } catch {
          /* Preserve later host ownership. */
        }
      },
    };
    const owner: Owner = { onEvent, handle, isActive: () => capture.active };
    Object.defineProperty(target, ownerKey, { configurable: true, value: owner });
    return handle;
  } catch {
    session?.dispose();
    for (const restore of restorers.reverse()) restore();
    return empty('unavailable');
  }
}
