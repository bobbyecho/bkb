import { expect, it } from 'vitest';
import { createReactNativeInspector } from '../packages/sdk/src/inspector-native';

function nativeRoot() {
  return { measure: (receive: (...values: number[]) => void) => receive(0, 0, 100, 100, 0, 0) };
}
const native = {
  AppState: { currentState: 'active' },
  Dimensions: { get: () => ({ width: 100, height: 100 }) },
  PixelRatio: { get: () => 1 },
  Platform: { OS: 'android' },
};
it('uses opaque root identity to distinguish identical-size roots and rejects an unavailable root', async () => {
  let root: unknown = nativeRoot();
  const inspector = createReactNativeInspector({
    enabled: true,
    root: () => root,
    native: () => native,
  });
  try {
    const initial = await inspector.measure();
    expect(initial.rootId).toBeTruthy();
    expect((await inspector.measure()).rootId).toBe(initial.rootId);
    root = nativeRoot();
    const modal = await inspector.measure();
    expect(modal.root).toEqual(initial.root);
    expect(modal.rootId).not.toBe(initial.rootId);
    root = null;
    await expect(inspector.measure()).rejects.toThrow('active native inspection root');
  } finally {
    inspector.dispose();
  }
});

it('rejects a root replaced while its asynchronous native measurement is pending', async () => {
  let receive: ((...values: number[]) => void) | undefined;
  let root: unknown = {
    measure: (callback: (...values: number[]) => void) => {
      receive = callback;
    },
  };
  const inspector = createReactNativeInspector({
    enabled: true,
    root: () => root,
    native: () => native,
  });
  try {
    const pending = inspector.measure();
    const rejected = expect(pending).rejects.toThrow('root changed');
    await expect.poll(() => !!receive).toBe(true);
    root = nativeRoot();
    receive?.(0, 0, 100, 100, 0, 0);
    await rejected;
  } finally {
    inspector.dispose();
  }
});

it('contains root callback failures that occur after native measurement has started', async () => {
  let receive: ((...values: number[]) => void) | undefined;
  let unavailable = false;
  const root = {
    measure: (callback: (...values: number[]) => void) => {
      receive = callback;
    },
  };
  const inspector = createReactNativeInspector({
    enabled: true,
    native: () => native,
    root: () => {
      if (unavailable) throw new Error('Root lookup failed');
      return root;
    },
  });
  try {
    const pending = inspector.measure();
    const rejected = expect(pending).rejects.toThrow('root unavailable');
    await expect.poll(() => !!receive).toBe(true);
    unavailable = true;
    expect(() => receive?.(0, 0, 100, 100, 0, 0)).not.toThrow();
    await rejected;
  } finally {
    inspector.dispose();
  }
});
