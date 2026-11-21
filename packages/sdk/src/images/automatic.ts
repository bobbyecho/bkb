import { createElement, forwardRef, useMemo, useRef } from 'react';
import type { ComponentType, Ref } from 'react';
import type { ImageDiagnostics } from './client';
import type { ImageProvider } from '../../../protocol/src/image-provider';
import { createTrackedImage } from './react';

type ImageComponent = ComponentType<{ source?: unknown; ref?: Ref<unknown> }>;
type Provider = ImageProvider['providerId'];
let installed: ImageDiagnostics | undefined;
let pixelRatio: number | undefined;
const wrappers = new WeakMap<object, Map<Provider, ImageComponent>>();

export function installAutomaticImages(
  diagnostics: ImageDiagnostics,
  options: { pixelRatio?: number } = {},
): () => void {
  if (installed && installed !== diagnostics)
    throw new Error('Dispose the existing automatic Images integration first.');
  installed = diagnostics;
  pixelRatio = options.pixelRatio;
  return () => {
    if (installed === diagnostics) installed = undefined;
  };
}

export function automaticImage(Component: ImageComponent, provider: Provider): ImageComponent {
  let providers = wrappers.get(Component);
  if (!providers) {
    providers = new Map();
    wrappers.set(Component, providers);
  }
  const existing = providers.get(provider);
  if (existing) return existing;
  const AutomaticImage = forwardRef<
    unknown,
    { source?: unknown; bkbSource?: unknown; bkbThumbnail?: unknown }
  >((props, ref) => {
    // Keep the mount's integration owner stable: late setup must not remount a native image.
    const { owner, ratio } = useRef({ owner: installed, ratio: pixelRatio }).current;
    const Tracked = useMemo(
      () => (owner ? createTrackedImage(Component, owner, provider) : Component),
      [owner],
    );
    const forwarded = { ...props };
    if (!owner) {
      delete forwarded.bkbSource;
      delete forwarded.bkbThumbnail;
    }
    return createElement(Tracked, {
      ...forwarded,
      ...(owner && ratio !== undefined ? { bkbPixelRatio: ratio } : {}),
      ref,
    });
  });
  AutomaticImage.displayName = 'BKBAutomaticImage';
  providers.set(provider, AutomaticImage);
  return AutomaticImage;
}
