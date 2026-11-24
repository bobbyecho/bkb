import { loggingEnabled } from '../environment';
import { RenderObserver } from './observer';
import type { RenderObserverOptions } from './observer';
import type { RenderProvider, RenderTrackingState } from '../../../protocol/src/renders-provider';
export type {
  RenderCategory,
  RenderPreview,
  RenderCause,
  RenderChange,
  RenderSource,
  RenderEvent,
  RenderTrackingState,
  RenderProvider,
  RenderHighlightSettings,
  RenderHighlightState,
  RenderHostTarget,
  RenderWork,
} from '../../../protocol/src/renders-provider';
export type { RenderObserverOptions };
declare const global: object | undefined;
export function createRenderObserver(options: RenderObserverOptions = {}): RenderProvider {
  const state: RenderTrackingState = {
    status: 'disabled',
    reason: 'Development observer disabled',
    backends: [],
  };
  const disabled: RenderProvider = {
    enabled: false,
    instanceId: 'disabled',
    start: () => state,
    stop: () => state,
    reset: () => state,
    subscribe: () => () => undefined,
    dispose: () => undefined,
  };
  if (!loggingEnabled(options.enabled ?? true)) return disabled;
  const target = options.target ?? (typeof global === 'undefined' ? undefined : global);
  if (!target) return disabled;
  return new RenderObserver(target, options.includeNames?.slice(0, 100));
}

export { createRenderOverlay } from './overlay';
export type { RenderOverlay, RenderOverlayOptions, RenderOverlayFrame, RenderBox } from './overlay';
export type { NativeMeasure, RenderRect } from './geometry';
