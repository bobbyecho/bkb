export type {
  InspectorProvider,
  InspectorGeometry,
  InspectorSelection,
} from '../../protocol/src/inspector-provider';
import { InspectorUnavailable } from './inspector-error';
import { readInspectorOrientation } from './inspector-orientation';
import { inspectNativeView } from './inspector-renderer';
import { loggingEnabled } from './environment';
import { createId } from './types';
import { summarizeInspectorSelection, nativeMethod, nativeProperty } from './inspector-values';
import type {
  InspectorGeometry,
  InspectorProvider,
  InspectorSelection,
} from '../../protocol/src/inspector-provider';
declare const global: { __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown };
export interface ReactNativeInspectorConfig {
  enabled?: boolean;
  root(): unknown;
  native(): unknown;
}
export function createReactNativeInspector(config: ReactNativeInspectorConfig): InspectorProvider {
  if (!loggingEnabled(config.enabled ?? true))
    return {
      instanceId: 'disabled',
      enabled: false,
      measure: () => Promise.reject(new Error('Inspector disabled.')),
      inspect: () => Promise.reject(new Error('Inspector disabled.')),
      dispose: () => undefined,
    };
  return new ReactNativeInspector(
    () => config.root(),
    () => config.native(),
  );
}
class ReactNativeInspector implements InspectorProvider {
  readonly instanceId = createId();
  readonly enabled = true;
  private stopped = false;
  private readonly rootIds = new WeakMap<object, string>();
  private readonly pending = new Set<(error: Error) => void>();
  constructor(
    private readonly root: () => unknown,
    private readonly native: () => unknown,
  ) {}
  measure(): Promise<InspectorGeometry> {
    return this.callback((resolve, reject) => {
      const native = this.native();
      if (nativeProperty(nativeProperty(native, 'AppState'), 'currentState') !== 'active')
        throw new InspectorUnavailable(
          'Bring the inspected development application to the foreground.',
        );
      const dimensions = nativeProperty(native, 'Dimensions');
      const screen = nativeMethod(dimensions, 'get')('screen');
      const pixelRatio = Number(nativeMethod(nativeProperty(native, 'PixelRatio'), 'get')());
      const root = this.root();
      const rootId = this.rootIdentity(root);
      nativeMethod(
        root,
        'measure',
      )((_x: number, _y: number, width: number, height: number, pageX: number, pageY: number) => {
        try {
          if (this.root() !== root) {
            reject(new InspectorUnavailable('Inspection root changed. Capture again.'));
            return;
          }
          readInspectorOrientation(
            native,
            (interfaceOrientation) =>
              resolve({
                rootId,
                root: { width, height, pageX, pageY },
                pixelRatio,
                screen: {
                  width: Number(nativeProperty(screen, 'width')),
                  height: Number(nativeProperty(screen, 'height')),
                },
                ...(interfaceOrientation ? { interfaceOrientation } : {}),
              }),
            reject,
          );
        } catch {
          reject(new InspectorUnavailable('Inspection root unavailable. Capture again.'));
        }
      });
    });
  }
  inspect(x: number, y: number, index?: number): Promise<InspectorSelection> {
    return this.callback((resolve, reject) => {
      const root = this.root();
      inspectNativeView(
        global.__REACT_DEVTOOLS_GLOBAL_HOOK__,
        this.native(),
        root,
        x,
        y,
        (selection: unknown) => {
          try {
            if (this.root() !== root) throw new Error('Inspection root changed.');
            resolve(summarizeInspectorSelection(selection, index));
          } catch {
            reject(new InspectorUnavailable('Inspector selection unavailable. Capture again.'));
          }
        },
        reject,
      );
    });
  }
  private rootIdentity(root: unknown): string {
    if (!root || (typeof root !== 'object' && typeof root !== 'function'))
      throw new InspectorUnavailable('Mount the active native inspection root before capturing.');
    const existing = this.rootIds.get(root);
    if (existing) return existing;
    const id = createId();
    this.rootIds.set(root, id);
    return id;
  }
  private callback<T>(
    operation: (resolve: (value: T) => void, reject: (error: Error) => void) => void,
  ): Promise<T> {
    if (this.stopped) return Promise.reject(new Error('Inspector disposed.'));
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error, value?: T): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(dispatch);
        this.pending.delete(cancel);
        if (error) reject(error);
        else if (value !== undefined) resolve(value);
      };
      const cancel = (error: Error): void => finish(error);
      const timer = setTimeout(
        () =>
          cancel(
            new InspectorUnavailable(
              'Native inspector callback timed out. Check that the root is mounted.',
            ),
          ),
        3000,
      );
      this.pending.add(cancel);
      const dispatch = setTimeout(() => {
        try {
          operation((value) => finish(undefined, value), cancel);
        } catch (error) {
          cancel(
            error instanceof InspectorUnavailable
              ? error
              : new InspectorUnavailable('Native inspector operation unavailable.'),
          );
        }
      }, 0);
    });
  }
  dispose(): void {
    this.stopped = true;
    for (const cancel of this.pending) cancel(new Error('Inspector disposed.'));
    this.pending.clear();
  }
}
