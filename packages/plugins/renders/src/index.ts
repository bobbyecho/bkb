import { createRenderObserver } from '@bkb/core/renders';
import type { BkbPlugin } from '@bkb/core/register';

declare const __DEV__: boolean | undefined;

// Re-renders for the BKB desktop. Listing this package in the `bkbPlugins` option of
// `@bkb/core/babel` registers the render observer with the logger; tracking itself starts
// only from the desktop, and release builds never load this file.
const plugin: BkbPlugin = {
  name: 'renders',
  extend: () => ({
    renders: createRenderObserver({ enabled: typeof __DEV__ !== 'undefined' && __DEV__ }),
  }),
};

export default plugin;
