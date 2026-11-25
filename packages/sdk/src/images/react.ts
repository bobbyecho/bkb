import { createElement, forwardRef, useLayoutEffect, useMemo, useRef } from 'react';
import type {
  ComponentType,
  ForwardRefExoticComponent,
  PropsWithoutRef,
  ReactElement,
  RefAttributes,
} from 'react';
import { createId } from '../types';
import { ImageLoadObserver } from './observer';
import { imageSourceKey } from './privacy';
import { safelyObserve } from './callbacks';
import type { ImageDiagnostics } from './client';
import type { ImageProvider, ImageSourceLocation } from '../../../protocol/src/image-provider';

export interface TrackedImageMetadata {
  bkbSource?: ImageSourceLocation;
  bkbThumbnail?: string;
  bkbPixelRatio?: number;
}
const callbacks = ['onLoadStart', 'onLoad', 'onError', 'onLoadEnd', 'onProgress', 'onLayout'];

// Renders the app's own image component. The Babel plugin passes a function written as JSX in
// the app file, so the element goes through the app's JSX runtime: NativeWind and other
// className runtimes (react-native-css-interop) then style it exactly as without BKB.
export type ImageRender = (type: ComponentType<never>, props: object) => ReactElement;
const plainRender: ImageRender = (type, props) =>
  createElement(type as ComponentType<object>, props);

export function createTrackedImage<P extends { source?: unknown }, R = unknown>(
  Component: ComponentType<P>,
  diagnostics: ImageDiagnostics,
  providerId: ImageProvider['providerId'] = 'react-native-image',
  render: ImageRender = plainRender,
): ForwardRefExoticComponent<PropsWithoutRef<P & TrackedImageMetadata> & RefAttributes<R>> {
  if (!diagnostics.enabled)
    return forwardRef<R, P & TrackedImageMetadata>((props, ref) => {
      const original = { ...props } as P & TrackedImageMetadata;
      delete original.bkbSource;
      delete original.bkbThumbnail;
      delete original.bkbPixelRatio;
      return render(Component as ComponentType<never>, { ...original, ref });
    });
  const TrackedImage = forwardRef<R, P & TrackedImageMetadata>((props, ref) => {
    const identity = useRef({ instanceId: createId(), revision: 0 });
    const sourceKey = imageSourceKey(props.source);
    const observer = useMemo(
      () =>
        new ImageLoadObserver(
          diagnostics,
          providerId,
          identity.current.instanceId,
          identity.current.revision++,
          props.source,
          props.bkbSource,
          undefined,
          props.bkbThumbnail,
          props.bkbPixelRatio,
        ),
      // The key compares source descriptors without invoking getters or exposing request headers.
      [sourceKey],
    );
    const current = useRef(observer);
    current.current = observer;
    useLayoutEffect(() => () => current.current.dispose('Image instance unmounted'), []);
    useLayoutEffect(() => {
      observer.mount();
      return () => observer.dispose('Image source changed');
    }, [observer]);
    const original = { ...props } as P & TrackedImageMetadata;
    delete original.bkbSource;
    delete original.bkbThumbnail;
    delete original.bkbPixelRatio;
    const observed = diagnostics.enabled ? wrapCallbacks(original, observer, providerId) : original;
    return render(Component as ComponentType<never>, { ...observed, ref });
  });
  TrackedImage.displayName = 'BKBTrackedImage';
  return TrackedImage;
}

function wrapCallbacks<P extends object>(
  props: P,
  observer: ImageLoadObserver,
  provider: ImageProvider['providerId'],
): P {
  const observed = { ...props };
  for (const name of callbacks) {
    const original: unknown = Reflect.get(props, name);
    Reflect.set(observed, name, function (this: unknown, ...arguments_: unknown[]): unknown {
      safelyObserve(observer, provider, name, arguments_[0]);
      return typeof original === 'function'
        ? (Reflect.apply(original, this, arguments_) as unknown)
        : undefined;
    });
  }
  return observed;
}
