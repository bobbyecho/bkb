import { createRenderObserver } from '@bkbdev/core/renders';
import type { BkbPlugin } from '@bkbdev/core/register';

// Re-renders for the BKB desktop. Listing this package in the `bkbPlugins` option of
// `@bkbdev/core/babel` registers the render observer with the logger; tracking itself starts
// only from the desktop, and release builds never load this file.
const plugin: BkbPlugin = {
  name: 'renders',
  extend: () => ({
    renders: createRenderObserver(),
  }),
};

export default plugin;
