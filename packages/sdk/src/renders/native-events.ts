import type { RenderOverlay } from './overlay';
interface Subscription {
  remove(): void;
}
interface NativeEvents<T, Name extends string> {
  addEventListener(event: Name, receive: (value: T) => void): Subscription | void;
  removeEventListener?(event: Name, receive: (value: T) => void): void;
}
export interface OverlayNativeEvents {
  AccessibilityInfo: NativeEvents<boolean, 'reduceMotionChanged'> & {
    isReduceMotionEnabled(): Promise<boolean>;
  };
  Dimensions: NativeEvents<unknown, 'change'>;
  AppState: NativeEvents<string, 'change'> & { currentState?: string | null };
}
function listen<T, Name extends string>(
  source: NativeEvents<T, Name>,
  name: Name,
  receive: (value: T) => void,
): () => void {
  const subscription = source.addEventListener(name, receive);
  return () => (subscription ? subscription.remove() : source.removeEventListener?.(name, receive));
}
export function observeNativeEvents(
  overlay: RenderOverlay,
  native: OverlayNativeEvents,
): () => void {
  let alive = true,
    changed = false;
  overlay.setReducedMotion(true);
  overlay.setForeground(native.AppState.currentState === 'active');
  const cleanups = [
    listen(native.AccessibilityInfo, 'reduceMotionChanged', (value) => {
      changed = true;
      overlay.setReducedMotion(value);
    }),
    listen(native.Dimensions, 'change', () => overlay.invalidate()),
    listen(native.AppState, 'change', (value) => overlay.setForeground(value === 'active')),
  ];
  void native.AccessibilityInfo.isReduceMotionEnabled()
    .then((value) => {
      if (alive && !changed) overlay.setReducedMotion(value);
    })
    .catch(() => undefined);
  return () => {
    alive = false;
    for (const cleanup of cleanups.reverse()) cleanup();
    overlay.invalidate();
  };
}
