import { createId } from '../types';
import { read, object } from './access';
import { commitHook, observeHook } from './hook';
import { renderBackend, component, worked, displayName } from './backend';
import type { RenderBackend } from './backend';
import { snapshot, changes } from './snapshot';
import type { RenderSnapshot } from './snapshot';
import { RenderValues } from './values';
import { hostTargets, instrumentationNames } from './hosts';
import type {
  RenderEvent,
  RenderCause,
  RenderProvider,
  RenderTrackingState,
  RenderWork,
  RenderHighlightSettings,
  RenderHighlightState,
} from '../../../protocol/src/renders-provider';
interface Instance {
  id: string;
  lastSide: number;
  snapshot: RenderSnapshot;
  renders: number;
  mounts: number;
  active: boolean;
}
export interface RenderObserverOptions {
  enabled?: boolean;
  target?: object;
  includeNames?: string[];
}
export class RenderObserver implements RenderProvider {
  readonly enabled = true;
  readonly instanceId = createId();
  private baseline = '';
  private instances = new WeakMap<object, Instance>();
  private sides = new WeakMap<object, number>();
  private nextSide = 0;
  private values = new RenderValues();
  private count = 0;
  private sequence = 0;
  private active = false;
  private disposed = false;
  private truncated = false;
  private readonly listeners = new Set<(event: RenderEvent) => void>();
  private readonly workListeners = new Set<(work: RenderWork) => void>();
  private overlayHandler: ((settings: RenderHighlightSettings) => RenderHighlightState) | undefined;
  private cleanups: Array<() => void> = [];
  constructor(
    private readonly target: object,
    private readonly includeNames: string[] | undefined,
  ) {}
  start(baselineId: string): RenderTrackingState {
    this.stop();
    if (this.disposed || !baselineId || baselineId.length > 256)
      return this.state('unavailable', 'Invalid or disposed observer');
    const connection = commitHook(this.target);
    if (!connection)
      return this.state(
        'unavailable',
        'React DevTools commit hook unavailable; load after RN initializes its development hook.',
      );
    const backends = Array.from(connection.renderers.values())
      .map(renderBackend)
      .filter((value): value is RenderBackend => !!value);
    if (!backends.length)
      return this.state(
        'unavailable',
        'No supported React 16.11+, 17, 18 or 19 renderer is registered.',
      );
    this.baseline = baselineId;
    this.active = true;
    try {
      this.cleanups.push(
        observeHook(connection.hook, 'onCommitFiberRoot', (args) => {
          const backend = renderBackend(connection.renderers.get(args[0]));
          if (backend && this.active)
            this.walk(read(args[1], 'current'), backend, String(args[0]), false);
        }),
      );
      this.cleanups.push(
        observeHook(connection.hook, 'onCommitFiberUnmount', (args) => this.unmount(args[1])),
      );
      connection.renderers.forEach((renderer, id) => {
        const backend = renderBackend(renderer);
        if (backend)
          for (const root of connection.roots(id))
            this.walk(read(root, 'current'), backend, String(id), true);
      });
      this.emitWork({ kind: 'status', active: true });
      return {
        status: 'tracking',
        reason: 'Committed component work only; no profiling or render durations.',
        backends: backends.map((backend) => backend.name),
      };
    } catch {
      this.stop();
      return this.state('unavailable', 'Commit hook could not be observed safely.');
    }
  }
  stop(): RenderTrackingState {
    this.active = false;
    this.emitWork({ kind: 'status', active: false });
    for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
    this.instances = new WeakMap();
    this.sides = new WeakMap();
    this.nextSide = 0;
    this.values = new RenderValues();
    this.count = 0;
    this.truncated = false;
    return this.state('idle', 'Tracking stopped');
  }
  reset(baselineId: string): RenderTrackingState {
    return this.start(baselineId);
  }
  subscribe(receive: (event: RenderEvent) => void): () => void {
    this.listeners.add(receive);
    return () => this.listeners.delete(receive);
  }
  dispose(): void {
    this.stop();
    this.disposed = true;
    this.listeners.clear();
    this.workListeners.clear();
    this.overlayHandler = undefined;
  }
  subscribeWork(receive: (work: RenderWork) => void): () => void {
    this.workListeners.add(receive);
    receive({ kind: 'status', active: this.active });
    return () => this.workListeners.delete(receive);
  }
  bindOverlay(configure: (settings: RenderHighlightSettings) => RenderHighlightState): () => void {
    if (this.overlayHandler) throw new Error('One overlay controller per observer is supported.');
    this.overlayHandler = configure;
    return () => {
      if (this.overlayHandler === configure) this.overlayHandler = undefined;
    };
  }
  configureOverlay(settings: RenderHighlightSettings): RenderHighlightState | undefined {
    return this.overlayHandler?.(settings);
  }
  private emitWork(work: RenderWork): void {
    for (const receive of this.workListeners)
      try {
        receive(work);
      } catch {
        /* Visual diagnostics cannot fail a React commit. */
      }
  }
  private state(status: RenderTrackingState['status'], reason: string): RenderTrackingState {
    return { status, reason, backends: [] };
  }
  private emit(event: RenderEvent): void {
    for (const receive of this.listeners)
      try {
        receive(event);
      } catch {
        /* A sink cannot interrupt React. */
      }
  }
  private walk(root: unknown, backend: RenderBackend, rendererId: string, seed: boolean): void {
    const stack: Array<{ fiber: unknown; parent?: Instance; parentWorked: boolean }> = [
      { fiber: root, parentWorked: false },
    ];
    const seen = new Set<object>();
    while (stack.length && seen.size < 8192 && this.active) {
      const item = stack.pop();
      if (!item || !object(item.fiber) || seen.has(item.fiber)) continue;
      const fiber = item.fiber;
      seen.add(fiber);
      const sibling = read(fiber, 'sibling');
      if (sibling) stack.push({ ...item, fiber: sibling });
      if (component(fiber) && instrumentationNames.indexOf(displayName(fiber)) >= 0) continue;
      let parent = item.parent,
        parentWorked = item.parentWorked;
      if (component(fiber) && this.included(displayName(fiber))) {
        const result = this.visit(fiber, backend, rendererId, seed, parent, parentWorked);
        if (result) {
          parent = result.instance;
          parentWorked = result.work;
        }
      }
      const child = read(fiber, 'child');
      if (child) stack.push({ fiber: child, ...(parent ? { parent } : {}), parentWorked });
    }
    if (stack.length) this.truncated = true;
  }
  private included(name: string): boolean {
    return (
      instrumentationNames.indexOf(name) < 0 &&
      (!this.includeNames || this.includeNames.indexOf(name) >= 0)
    );
  }
  private visit(
    fiber: object,
    backend: RenderBackend,
    rendererId: string,
    seed: boolean,
    parent: Instance | undefined,
    parentWorked: boolean,
  ): { instance: Instance; work: boolean } | undefined {
    const alternate = read(fiber, 'alternate');
    let instance =
      this.instances.get(fiber) ?? (object(alternate) ? this.instances.get(alternate) : undefined);
    const fresh = !instance;
    if (!instance) {
      if (this.count >= 512) {
        this.truncated = true;
        return;
      }
      instance = {
        id: this.instanceId + ':' + ++this.sequence,
        lastSide: this.side(object(alternate) ? alternate : fiber),
        snapshot: snapshot(alternate ?? fiber, backend, this.values),
        renders: 0,
        mounts: 0,
        active: true,
      };
      this.count++;
    }
    this.instances.set(fiber, instance);
    if (object(alternate)) this.instances.set(alternate, instance);
    const side = this.side(fiber);
    const work = !seed && worked(fiber, backend) && (fresh || instance.lastSide !== side);
    instance.lastSide = side;
    if (seed) instance.snapshot = snapshot(fiber, backend, this.values);
    if (!work) return { instance, work: false };
    const after = snapshot(fiber, backend, this.values);
    const phase = fresh && !alternate ? 'mount' : 'update';
    const changed = phase === 'mount' ? [] : changes(instance.snapshot, after);
    if (phase === 'mount') instance.mounts++;
    else instance.renders++;
    const causes: RenderCause[] = Array.from(new Set(changed.map((change) => change.category))).map(
      (kind) => ({ kind, confidence: 'observed' }),
    );
    if (!causes.length) {
      if (phase === 'mount')
        causes.push({ kind: 'unknown', reason: 'Initial mount; not a re-render' });
      else if (parent && parentWorked && !after.partial && !instance.snapshot.partial)
        causes.push({ kind: 'parent', confidence: 'possible', parentInstanceId: parent.id });
      else
        causes.push({
          kind: 'unknown',
          reason:
            after.partial || instance.snapshot.partial
              ? 'Some hook/context values are unavailable'
              : 'No observable own change or parent evidence',
        });
    }
    instance.snapshot = after;
    if (phase === 'update' && this.workListeners.size)
      this.emitWork({ kind: 'update', instanceId: instance.id, targets: hostTargets(fiber) });
    this.emit({
      kind: 'renders.committed',
      baselineId: this.baseline,
      instanceId: instance.id,
      displayName: displayName(fiber),
      phase,
      renderCount: instance.renders,
      mountCount: instance.mounts,
      causes,
      changes: changed,
      truncated: this.truncated || after.partial || changed.length === 10,
      backend: backend.name,
      rendererId,
      ...(after.source ? { source: after.source } : {}),
    });
    return { instance, work: true };
  }
  private unmount(fiber: unknown): void {
    if (!this.active || !object(fiber)) return;
    const instance = this.instances.get(fiber);
    if (!instance?.active) return;
    instance.active = false;
    this.emitWork({ kind: 'unmount', instanceId: instance.id });
    this.count--;
    instance.snapshot = { fields: new Map(), partial: false };
    this.instances.delete(fiber);
    const alternate = read(fiber, 'alternate');
    if (object(alternate)) this.instances.delete(alternate);
    this.emit({ kind: 'renders.unmounted', baselineId: this.baseline, instanceId: instance.id });
  }
  private side(fiber: object): number {
    const found = this.sides.get(fiber);
    if (found !== undefined) return found;
    const side = ++this.nextSide;
    this.sides.set(fiber, side);
    return side;
  }
}
