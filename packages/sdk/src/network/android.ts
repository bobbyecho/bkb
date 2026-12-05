import { loggingEnabled } from '../environment';
import { nativeItems } from './native-event';
import { withNativeReport } from './native-coverage';
import { unverifiedApis } from './reporter';
import type { NetworkCoverage } from './reporter';
import type { ImageLoad, NetworkEvent } from '../../../protocol/src/network-provider';
export interface AndroidNetworkBridge {
  version: number;
  start(): void;
  stop(): void;
  // Which image libraries are present and hooked (BKBCoverage). Older native copies lack it.
  getCoverage?: () => Promise<unknown>;
}
// The native report is read when capture starts and again after these delays (milliseconds):
// an image library that loads lazily is only hooked once the app first builds it.
const COVERAGE_REFRESH_DELAYS = [5000, 20000];
export interface AndroidNetworkCaptureOptions {
  enabled?: boolean;
  bridge: AndroidNetworkBridge | undefined;
  subscribe: (receive: (event: unknown) => void) => () => void;
  onEvent: (event: NetworkEvent) => void;
  // A load an image library reported. It is not a request: the desktop joins it to its row.
  onImageLoad?: (load: ImageLoad) => void;
  // Called with the updated coverage whenever the native report changes it.
  onCoverage?: (coverage: NetworkCoverage) => void;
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
    coverage.apis[0] = {
      api: 'Android configured OkHttp clients',
      status: 'available',
      reason:
        "Debug-build interceptor on React Native's shared OkHttp client. Requests the JS hook does not see (images, native libraries); metadata only, ends at headers.",
    };
    observer = new NativeObserver(options, bridge, coverage);
    observer.start();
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
  private readonly timers: Array<ReturnType<typeof setTimeout>> = [];
  private readonly baseApis: NetworkCoverage['apis'];
  private reported = '';
  private readonly pending = new Map<string, Extract<NetworkEvent, { phase: 'start' }>>();
  constructor(
    private readonly options: AndroidNetworkCaptureOptions,
    private readonly bridge: AndroidNetworkBridge,
    private readonly coverage: NetworkCoverage,
  ) {
    this.baseApis = coverage.apis.slice();
  }
  start(): void {
    this.remove = this.options.subscribe((value) => this.receive(value));
    this.bridge.start();
    this.refreshCoverage();
    for (const delay of COVERAGE_REFRESH_DELAYS)
      this.timers.push(setTimeout(() => this.refreshCoverage(), delay));
  }
  // Asks native for its coverage report. An older native copy without the method, or a failed
  // call, leaves the coverage as it was.
  private refreshCoverage(): void {
    const getCoverage = this.bridge.getCoverage;
    if (!this.active || typeof getCoverage !== 'function') return;
    try {
      Promise.resolve(getCoverage.call(this.bridge)).then(
        (report) => this.applyReport(report),
        () => undefined,
      );
    } catch {
      /* A bridge that throws synchronously has no report. */
    }
  }
  private applyReport(report: unknown): void {
    if (!this.active) return;
    const apis = withNativeReport(this.baseApis, report);
    const key = JSON.stringify(apis);
    if (key === this.reported) return;
    this.reported = key;
    this.coverage.apis = apis;
    try {
      this.options.onCoverage?.(this.coverage);
    } catch {
      /* A sink failure cannot stop capture. */
    }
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
    for (const timer of this.timers.splice(0)) clearTimeout(timer);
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
