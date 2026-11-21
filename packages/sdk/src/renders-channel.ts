import type {
  RenderProvider,
  RenderEvent,
  RenderTrackingState,
  RenderHighlightSettings,
} from '../../protocol/src/renders-provider';
import type { TransportExtension } from './transport';
import { read } from './renders/access';
export class RendersChannel implements TransportExtension {
  readonly hello: Record<string, unknown>;
  send: (message: unknown) => boolean = () => false;
  record: (event: RenderEvent) => void = () => undefined;
  private readonly remove: () => void;
  private readonly seen = new Set<string>();
  private stopped = false;
  private state: RenderTrackingState = {
    status: 'idle',
    reason: 'Tracking has not started',
    backends: [],
  };
  constructor(
    private readonly provider: RenderProvider,
    private readonly runtimeInstanceId: string,
  ) {
    this.hello = { renders: provider.instanceId };
    this.remove = provider.subscribe((event) => {
      if (!this.stopped) this.record(event);
    });
  }
  receive(message: unknown): void {
    if (
      read(message, 'type') !== 'renders-command' ||
      read(message, 'instanceId') !== this.provider.instanceId ||
      read(message, 'runtimeInstanceId') !== this.runtimeInstanceId
    )
      return;
    const requestId = read(message, 'requestId'),
      operation = read(message, 'operation'),
      baseline = read(message, 'baselineId');
    if (
      typeof requestId !== 'string' ||
      !requestId ||
      requestId.length > 256 ||
      this.seen.has(requestId)
    )
      return;
    if (
      operation !== 'start' &&
      operation !== 'stop' &&
      operation !== 'reset' &&
      operation !== 'highlight'
    )
      return;
    if (
      (operation === 'start' || operation === 'reset') &&
      (typeof baseline !== 'string' || !baseline || baseline.length > 256)
    )
      return;
    this.seen.add(requestId);
    if (this.seen.size > 64) this.seen.delete(this.seen.values().next().value ?? '');
    try {
      const state =
        operation === 'highlight'
          ? this.highlight(read(message, 'highlight'))
          : operation === 'stop'
            ? this.provider.stop()
            : operation === 'start'
              ? this.provider.start(String(baseline))
              : this.provider.reset(String(baseline));
      this.state = state;
      this.send({
        type: 'renders-result',
        requestId,
        instanceId: this.provider.instanceId,
        runtimeInstanceId: this.runtimeInstanceId,
        state,
      });
    } catch {
      this.send({
        type: 'renders-result',
        requestId,
        instanceId: this.provider.instanceId,
        runtimeInstanceId: this.runtimeInstanceId,
        state: { status: 'unavailable', reason: 'Observer command failed', backends: [] },
      });
    }
  }
  private highlight(value: unknown): RenderTrackingState {
    const mode = read(value, 'mode'),
      holdMs = read(value, 'holdMs'),
      intensity = read(value, 'intensity');
    if (
      (mode !== 'off' && mode !== 'outline' && mode !== 'flash') ||
      typeof holdMs !== 'number' ||
      typeof intensity !== 'number' ||
      !Number.isFinite(holdMs) ||
      !Number.isFinite(intensity) ||
      holdMs < 350 ||
      holdMs > 2000 ||
      intensity < 0.25 ||
      intensity > 1
    )
      throw new Error('Invalid highlight settings');
    const settings: RenderHighlightSettings = { mode, holdMs, intensity };
    const overlay = this.provider.configureOverlay?.(settings);
    return overlay
      ? { ...this.state, overlay }
      : {
          ...this.state,
          reason: 'Install an enabled render overlay host to highlight components.',
        };
  }
  disconnected(): void {
    this.provider.stop();
    this.seen.clear();
  }
  dispose(): void {
    this.stopped = true;
    this.remove();
    this.disconnected();
  }
}
