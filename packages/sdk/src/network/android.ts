import { loggingEnabled } from '../environment';
import { property, requestInfo } from './metadata';
import { omitted } from './privacy';
import { unverifiedApis } from './reporter';
import type { NetworkCoverage } from './reporter';
import type { NetworkEvent } from '../../../protocol/src/network-provider';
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
    try {
      const event = nativeEvent(value);
      if (!event) return;
      if (event.phase === 'start') {
        if (this.pending.size >= 128 || this.pending.has(event.requestId)) return;
        this.pending.set(event.requestId, event);
      } else if (!this.pending.delete(event.requestId)) return;
      this.options.onEvent(event);
    } catch {
      /* Diagnostics cannot fail native requests. */
    }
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
function nativeEvent(value: unknown): NetworkEvent | undefined {
  const phase = property(value, 'phase');
  const id = property(value, 'requestId');
  const timestamp = property(value, 'timestamp');
  if (
    (phase !== 'start' && phase !== 'end') ||
    typeof id !== 'string' ||
    id.length > 256 ||
    typeof timestamp !== 'number' ||
    !Number.isFinite(timestamp)
  )
    return;
  const base = {
    ...requestInfo(property(value, 'method'), property(value, 'url')),
    version: 1 as const,
    requestId: id,
    timestamp,
    transport: 'android-okhttp' as const,
  };
  if (phase === 'start') return { ...base, phase };
  const outcome = property(value, 'outcome');
  if (outcome !== 'response' && outcome !== 'error' && outcome !== 'abort') return;
  const status = property(value, 'status');
  const duration = property(value, 'durationMs');
  return {
    ...base,
    phase,
    outcome,
    boundary: outcome === 'response' ? 'headers' : 'none',
    ...(typeof status === 'number' && Number.isInteger(status) && status >= 0 && status <= 599
      ? { status }
      : {}),
    ...(typeof duration === 'number' && Number.isFinite(duration) && duration >= 0
      ? { durationMs: duration }
      : {}),
    response: { headers: {}, body: omitted('Native metadata collector does not read bodies') },
    ...{
      responseUrl: requestInfo(undefined, property(value, 'responseUrl')).url,
      redirected: property(value, 'redirected') === true,
    },
  };
}
