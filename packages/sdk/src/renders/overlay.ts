import type {
  RenderProvider,
  RenderWork,
  RenderHostTarget,
  RenderHighlightSettings,
  RenderHighlightState,
} from '../../../protocol/src/renders-provider';
import { measureTargets, validRect } from './geometry';
import type { NativeMeasure, RenderRect } from './geometry';
import { loggingEnabled } from '../environment';
export interface RenderBox extends RenderRect {
  instanceId: string;
  expiresAt: number;
}
export interface RenderOverlayFrame {
  hostId: object | undefined;
  boxes: RenderBox[];
  intensity: number;
}
export interface RenderOverlayOptions {
  enabled: boolean;
  observer: RenderProvider;
  measure: NativeMeasure;
}
export class RenderOverlay {
  private settings: RenderHighlightSettings = { mode: 'off', holdMs: 500, intensity: 1 };
  private reducedMotion = true;
  private active = false;
  private foreground = true;
  private disposed = false;
  private revision = 0;
  private host: { id: object; measure: (receive: (rect: RenderRect) => void) => void } | undefined;
  private readonly pending = new Map<string, RenderHostTarget[]>();
  private readonly boxes = new Map<string, RenderBox>();
  private readonly listeners = new Set<(frame: RenderOverlayFrame) => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private expiry: ReturnType<typeof setTimeout> | undefined;
  private readonly remove: () => void;
  private readonly unbind: () => void;
  readonly enabled: boolean;
  constructor(private readonly options: RenderOverlayOptions) {
    this.enabled = loggingEnabled(options.enabled) && options.observer.enabled;
    this.remove = this.enabled
      ? (options.observer.subscribeWork?.((work) => this.receive(work)) ?? (() => undefined))
      : () => undefined;
    this.unbind = this.enabled
      ? (options.observer.bindOverlay?.((settings) => this.configure(settings)) ??
        (() => undefined))
      : () => undefined;
  }
  configure(settings: RenderHighlightSettings): RenderHighlightState {
    if (
      ['off', 'outline', 'flash'].indexOf(settings.mode) < 0 ||
      !Number.isFinite(settings.holdMs) ||
      !Number.isFinite(settings.intensity)
    )
      throw new Error('Invalid highlight settings');
    this.settings = {
      mode: settings.mode,
      holdMs: Math.max(350, Math.min(2000, settings.holdMs)),
      intensity: Math.max(0.25, Math.min(1, settings.intensity)),
    };
    this.invalidate();
    return this.state();
  }
  state(): RenderHighlightState {
    return {
      ...this.settings,
      effectiveMode:
        !this.enabled || this.disposed
          ? 'off'
          : this.reducedMotion && this.settings.mode === 'flash'
            ? 'outline'
            : this.settings.mode,
      reducedMotion: this.reducedMotion,
      hostReady: !!this.host,
    };
  }
  attach(id: object, measure: (receive: (rect: RenderRect) => void) => void): void {
    if (this.disposed) return;
    this.invalidate();
    this.host = { id, measure };
    this.publish();
  }
  detach(id: object): void {
    if (this.host?.id !== id) return;
    this.host = undefined;
    this.invalidate();
  }
  setReducedMotion(value: boolean): void {
    if (this.reducedMotion === value) return;
    this.reducedMotion = value;
    this.invalidate();
  }
  setForeground(value: boolean): void {
    this.foreground = value;
    this.invalidate();
  }
  subscribe(receive: (frame: RenderOverlayFrame) => void): () => void {
    this.listeners.add(receive);
    receive(this.frame());
    return () => this.listeners.delete(receive);
  }
  invalidate(): void {
    this.revision++;
    if (this.timer !== undefined) clearTimeout(this.timer);
    if (this.expiry !== undefined) clearTimeout(this.expiry);
    this.timer = undefined;
    this.pending.clear();
    this.boxes.clear();
    this.publish();
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.remove();
    this.unbind();
    this.host = undefined;
    this.invalidate();
    this.listeners.clear();
  }
  private receive(work: RenderWork): void {
    if (work.kind === 'status') {
      this.active = work.active;
      this.invalidate();
      return;
    }
    if (work.kind === 'unmount') {
      this.pending.delete(work.instanceId);
      this.boxes.delete(work.instanceId);
      this.revision++;
      this.publish();
      return;
    }
    if (!this.active || !this.foreground || !this.host || this.state().effectiveMode === 'off')
      return;
    this.pending.delete(work.instanceId);
    this.pending.set(work.instanceId, work.targets);
    if (this.pending.size > 16) {
      const oldest = this.pending.keys().next().value;
      if (oldest) this.pending.delete(oldest);
    }
    if (!this.timer)
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.flush();
      }, 32);
  }
  private flush(): void {
    const host = this.host,
      revision = ++this.revision,
      items = Array.from(this.pending.entries());
    this.pending.clear();
    if (!host) return;
    let complete = false;
    const timeout = setTimeout(() => {
      complete = true;
    }, 200);
    try {
      host.measure((root) => {
        if (complete) return;
        complete = true;
        clearTimeout(timeout);
        if (!validRect(root)) return;
        void Promise.all(
          items.map(async ([instanceId, targets]) => ({
            instanceId,
            rect: await measureTargets(targets, root, this.options.measure),
          })),
        ).then((results) => {
          if (
            revision !== this.revision ||
            this.host !== host ||
            !this.active ||
            !this.foreground ||
            this.disposed
          )
            return;
          for (const { instanceId, rect } of results) {
            if (!rect) {
              this.boxes.delete(instanceId);
              continue;
            }
            this.boxes.delete(instanceId);
            this.boxes.set(instanceId, {
              ...rect,
              instanceId,
              expiresAt: Date.now() + this.settings.holdMs,
            });
            if (this.boxes.size > 16) {
              const oldest = this.boxes.keys().next().value;
              if (oldest) this.boxes.delete(oldest);
            }
          }
          this.publish();
          this.scheduleExpiry();
        });
      });
    } catch {
      clearTimeout(timeout);
    }
  }
  private scheduleExpiry(): void {
    clearTimeout(this.expiry);
    if (this.state().effectiveMode !== 'flash' || !this.boxes.size) return;
    const delay = Math.max(
      0,
      Math.min(...Array.from(this.boxes.values()).map((box) => box.expiresAt)) - Date.now(),
    );
    this.expiry = setTimeout(() => {
      for (const [id, box] of this.boxes) if (box.expiresAt <= Date.now()) this.boxes.delete(id);
      this.publish();
      this.scheduleExpiry();
    }, delay);
  }
  private frame(): RenderOverlayFrame {
    return {
      hostId: this.host?.id,
      boxes: Array.from(this.boxes.values()),
      intensity: this.settings.intensity,
    };
  }
  private publish(): void {
    for (const receive of this.listeners)
      try {
        receive(this.frame());
      } catch {
        /* A visual subscriber cannot interrupt React work. */
      }
  }
}
export function createRenderOverlay(options: RenderOverlayOptions): RenderOverlay {
  return new RenderOverlay(options);
}
