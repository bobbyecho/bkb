import { createElement, forwardRef, useMemo, useRef } from 'react';
import type { ComponentType, Ref } from 'react';
import type { ImageDiagnostics } from './client';
import type { ImageProvider } from '../../../protocol/src/image-provider';
import { createTrackedImage } from './react';

type ImageComponent = ComponentType<{ source?: unknown; ref?: Ref<unknown> }>;
type Provider = ImageProvider['providerId'];
// `@bkb/core/register` and the Babel-injected wrappers load this module through different
// bundles, so the installed integration lives on the global object, not in module state.
interface AutomaticState {
  installed?: ImageDiagnostics | undefined;
  pixelRatio?: number | undefined;
}
const STATE_KEY = Symbol.for('bkb.automaticImages');
const holder = globalThis as unknown as { [STATE_KEY]?: AutomaticState };
const state: AutomaticState = holder[STATE_KEY] ?? (holder[STATE_KEY] = {});
const wrappers = new WeakMap<object, Map<Provider, ImageComponent>>();

export function installAutomaticImages(
  diagnostics: ImageDiagnostics,
  options: { pixelRatio?: number } = {},
): () => void {
  if (state.installed && state.installed !== diagnostics)
    throw new Error('Dispose the existing automatic Images integration first.');
  state.installed = diagnostics;
  state.pixelRatio = options.pixelRatio;
  return () => {
    if (state.installed === diagnostics) state.installed = undefined;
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
    const { owner, ratio } = useRef({ owner: state.installed, ratio: state.pixelRatio }).current;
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
