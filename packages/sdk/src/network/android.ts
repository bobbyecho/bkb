import { loggingEnabled } from '../environment';
import { nativeItems } from './native-event';
import { unverifiedApis } from './reporter';
import type { NetworkCoverage } from './reporter';
import type { ImageLoad, NetworkEvent } from '../../../protocol/src/network-provider';
export interface AndroidNetworkBridge {
  version: number;
  start(): void;
  stop(): void;
}
export interface AndroidNetworkCaptureOptions {
  enabled?: boolean;
  bridge: AndroidNetworkBridge | undefined;
  subscribe: (receive: (event: unknown) => void) => () => void;
  onEvent: (event: NetworkEvent) => void;
  // A load an image library reported. It is not a request: the desktop joins it to its row.
  onImageLoad?: (load: ImageLoad) => void;
}
const owners = new WeakSet<object>();
export function installAndroidNetworkCapture(options: AndroidNetworkCaptureOptions): {
  status: 'installed' | 'unavailable' | 'disabled';
  coverage: NetworkCoverage;
  dispose: () => void;
} {
  const available = loggingEnabled(options.enabled ?? true);
  const coverage: NetworkCoverage = {
    mode: 'android-okhttp',
    apis: [
      {
        api: 'Android configured OkHttp clients',
        status: 'unavailable',
        reason: 'Needs the Android debug build with the BKB library linked (bridge v1).',
      },
      ...unverifiedApis(),
    ],
  };
  const empty = {
    status: available ? ('unavailable' as const) : ('disabled' as const),
    coverage,
    dispose: () => undefined,
  };
  if (!available) return empty;
  let observer: NativeObserver | undefined;
  try {
    const bridge = options.bridge;
    if (!bridge || bridge.version !== 1 || owners.has(bridge)) return empty;
    owners.add(bridge);
    observer = new NativeObserver(options, bridge);
    observer.start();
    coverage.apis[0] = {
      api: 'Android configured OkHttp clients',
      status: 'available',
      reason:
        "Debug-build interceptor on React Native's shared OkHttp client. Requests the JS hook does not see (images, native libraries); metadata only, ends at headers.",
    };
    return {
      status: 'installed',
      coverage,
      dispose: () => observer?.dispose(),
    };
  } catch {
    observer?.dispose();
    return empty;
  }
}
class NativeObserver {
  private active = true;
  private remove: (() => void) | undefined;
  private readonly pending = new Map<string, Extract<NetworkEvent, { phase: 'start' }>>();
  constructor(
    private readonly options: AndroidNetworkCaptureOptions,
    private readonly bridge: AndroidNetworkBridge,
  ) {}
  start(): void {
    this.remove = this.options.subscribe((value) => this.receive(value));
    this.bridge.start();
  }
  private receive(value: unknown): void {
    if (!this.active) return;
    for (const item of nativeItems(value)) {
      try {
        if (item.kind === 'image-load') this.options.onImageLoad?.(item.load);
        else this.receiveNetwork(item.event);
      } catch {
        /* Diagnostics cannot fail native requests. */
      }
    }
  }
  private receiveNetwork(event: NetworkEvent): void {
    if (event.phase === 'start') {
      if (this.pending.size >= 128 || this.pending.has(event.requestId)) return;
      this.pending.set(event.requestId, event);
    } else if (!this.pending.delete(event.requestId)) return;
    this.options.onEvent(event);
  }
  dispose(): void {
    if (!this.active) return;
    this.active = false;
    for (const event of this.pending.values()) {
      try {
        this.options.onEvent({
          ...event,
          phase: 'end',
          timestamp: Date.now(),
          outcome: 'interrupted',
          boundary: 'none',
        });
      } catch {
        /* Continue cleanup after a sink failure. */
      }
    }
    this.pending.clear();
    try {
      this.remove?.();
    } catch {
      /* Native stop still owns cleanup. */
    }
    owners.delete(this.bridge);
    try {
      this.bridge.stop();
    } catch {
      /* Preserve application cleanup. */
    }
  }
}
