import { afterEach, expect, it, vi } from 'vitest';
import { createRenderOverlay, createRenderObserver } from '../packages/sdk/src/renders';
import type {
  RenderOverlayFrame,
  RenderProvider,
  RenderWork,
  NativeMeasure,
} from '../packages/sdk/src/renders';
import { hostTargets } from '../packages/sdk/src/renders/hosts';
import { observeNativeEvents } from '../packages/sdk/src/renders/native-events';
import { renderHarness } from './renders-harness';
afterEach(() => vi.useRealTimers());
function setup(measure: NativeMeasure = (_tag, receive) => receive(20, 30, 100, 50)) {
  vi.useFakeTimers();
  let receive: (work: RenderWork) => void = () => undefined;
  const provider: RenderProvider = {
    enabled: true,
    instanceId: 'observer',
    start: () => ({ status: 'tracking', reason: 'test', backends: [] }),
    stop: () => ({ status: 'idle', reason: 'test', backends: [] }),
    reset: () => ({ status: 'tracking', reason: 'test', backends: [] }),
    subscribe: () => () => undefined,
    dispose: () => undefined,
    subscribeWork: (listener) => {
      receive = listener;
      return () => {
        receive = () => undefined;
      };
    },
  };
  const overlay = createRenderOverlay({ enabled: true, observer: provider, measure });
  let frame: RenderOverlayFrame = { hostId: undefined, boxes: [], intensity: 1 };
  overlay.subscribe((value) => {
    frame = value;
  });
  overlay.attach({}, (callback) => callback({ x: 10, y: 10, width: 200, height: 200 }));
  receive({ kind: 'status', active: true });
  return {
    overlay,
    frame: () => frame,
    work: (id = 'component') =>
      receive({ kind: 'update', instanceId: id, targets: [{ tag: 1, clips: [] }] }),
    receive,
  };
}
it('defaults off, coalesces drawing independently of commit counts, normalizes flash hold, and expires', async () => {
  const measure = vi.fn(
    (_tag: number, receive: (x: number, y: number, width: number, height: number) => void) =>
      receive(20, 30, 100, 50),
  );
  const test = setup(measure);
  test.work();
  await vi.advanceTimersByTimeAsync(40);
  expect(measure).not.toHaveBeenCalled();
  expect(test.overlay.configure({ mode: 'flash', holdMs: 50, intensity: 2 })).toMatchObject({
    effectiveMode: 'outline',
    holdMs: 350,
    intensity: 1,
  });
  test.overlay.setReducedMotion(false);
  for (let index = 0; index < 100; index++) test.work();
  await vi.advanceTimersByTimeAsync(32);
  expect(measure).toHaveBeenCalledTimes(1);
  expect(test.frame().boxes).toMatchObject([{ x: 10, y: 20, width: 100, height: 50 }]);
  await vi.advanceTimersByTimeAsync(300);
  expect(test.frame().boxes).toHaveLength(1);
  test.work();
  await vi.advanceTimersByTimeAsync(32);
  await vi.advanceTimersByTimeAsync(349);
  expect(test.frame().boxes).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(test.frame().boxes).toHaveLength(0);
  test.overlay.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it('clips native window coordinates and ignores stale measurement after invalidate, unmount and stop', async () => {
  let resolve: (x: number, y: number, width: number, height: number) => void = () => undefined;
  const test = setup((_tag, receive) => {
    resolve = receive;
  });
  test.overlay.configure({ mode: 'outline', holdMs: 500, intensity: 0.6 });
  test.work();
  await vi.advanceTimersByTimeAsync(32);
  test.overlay.invalidate();
  resolve(0, 0, 999, 999);
  await vi.advanceTimersByTimeAsync(1);
  expect(test.frame().boxes).toHaveLength(0);
  test.work();
  await vi.advanceTimersByTimeAsync(32);
  resolve(0, 0, 999, 999);
  await vi.advanceTimersByTimeAsync(1);
  expect(test.frame().boxes).toMatchObject([{ x: 0, y: 0, width: 200, height: 200 }]);
  test.receive({ kind: 'unmount', instanceId: 'component' });
  expect(test.frame().boxes).toHaveLength(0);
  test.work();
  await vi.advanceTimersByTimeAsync(32);
  test.receive({ kind: 'status', active: false });
  resolve(20, 30, 100, 50);
  await vi.advanceTimersByTimeAsync(1);
  expect(test.frame().boxes).toHaveLength(0);
  test.overlay.dispose();
});
it('bounds boxes, retains outlines for reduced motion, and removes them on host/background changes', async () => {
  const test = setup();
  test.overlay.configure({ mode: 'flash', holdMs: 500, intensity: 1 });
  for (let index = 0; index < 40; index++) test.work(String(index));
  await vi.advanceTimersByTimeAsync(32);
  expect(test.frame().boxes).toHaveLength(16);
  await vi.advanceTimersByTimeAsync(3000);
  expect(test.frame().boxes).toHaveLength(16);
  test.overlay.setForeground(false);
  test.work();
  await vi.advanceTimersByTimeAsync(32);
  expect(test.frame().boxes).toHaveLength(0);
  const id = {};
  test.overlay.attach(id, (receive) => receive({ x: 0, y: 0, width: 100, height: 100 }));
  test.overlay.detach({});
  expect(test.overlay.state().hostReady).toBe(true);
  test.overlay.detach(id);
  expect(test.overlay.state().hostReady).toBe(false);
  test.overlay.dispose();
  test.work();
  expect(vi.getTimerCount()).toBe(0);
});
it('resolves Paper and Fabric tags, clipping ancestors, and skips hidden Offscreen trees', () => {
  const clip = {
    tag: 5,
    stateNode: { canonical: { nativeTag: 5, viewConfig: { uiViewClassName: 'RCTScrollView' } } },
  };
  const paper = { tag: 5, stateNode: { _nativeTag: 3 }, return: clip };
  const fabric = { tag: 5, stateNode: { canonical: { nativeTag: 7 } } };
  const hidden = { tag: 22, memoizedState: {}, child: fabric };
  expect(hostTargets({ child: { ...paper, sibling: hidden } })).toEqual([{ tag: 3, clips: [5] }]);
  expect(hostTargets({ child: fabric })).toEqual([{ tag: 7, clips: [] }]);
  expect(hostTargets({ return: hidden, child: fabric })).toEqual([]);
});
it('excludes the entire SDK overlay subtree from observer commits and host measurement', () => {
  const test = renderHarness(),
    observer = createRenderObserver({ enabled: true, target: test.target });
  const work: RenderWork[] = [];
  observer.subscribeWork?.((event) => work.push(event));
  observer.start('baseline');
  const child = {
    ...test.child,
    alternate: test.child,
    child: { ...test.child, tag: 5, stateNode: { _nativeTag: 42 } },
  };
  const overlay = {
    ...test.parent,
    type: { name: 'BKBRenderOverlayHost' },
    child: { ...test.child, type: { name: 'HookInsideOverlay' } },
  };
  test.root.current = {
    ...test.parent,
    alternate: test.parent,
    child: { ...child, sibling: overlay },
  };
  test.hook.onCommitFiberRoot(1, test.root);
  expect(work.filter((event) => event.kind === 'update')).toHaveLength(2);
  expect(work.filter((event) => event.kind === 'update').map((event) => event.targets)).toEqual([
    [{ tag: 42, clips: [] }],
    [{ tag: 42, clips: [] }],
  ]);
  observer.dispose();
});
it('supports legacy and modern event cleanup and prevents an old accessibility query overriding a newer event', async () => {
  const test = setup();
  let changed: (value: boolean) => void = () => undefined;
  let resolve: (value: boolean) => void = () => undefined;
  const remove = vi.fn(),
    legacyRemove = vi.fn();
  const cleanup = observeNativeEvents(test.overlay, {
    AccessibilityInfo: {
      addEventListener: (_name, listener) => {
        changed = listener;
        return { remove };
      },
      isReduceMotionEnabled: () =>
        new Promise((receive) => {
          resolve = receive;
        }),
    },
    Dimensions: { addEventListener: () => undefined, removeEventListener: legacyRemove },
    AppState: { currentState: 'active', addEventListener: () => ({ remove }) },
  });
  changed(true);
  resolve(false);
  await Promise.resolve();
  expect(test.overlay.state().reducedMotion).toBe(true);
  cleanup();
  expect(remove).toHaveBeenCalledTimes(2);
  expect(legacyRemove).toHaveBeenCalledOnce();
  test.overlay.dispose();
});
