import type { BkbPlugin } from '@bkbdev/core/register';
import { stateStoreProvider } from './provider';

export { trackStore } from './track';
export type { TrackableStore } from './track';
export type { TrackMeta } from '@bkbdev/core/plugin';
export { onStoreUpdate, listStores, droppedUpdateCount } from './hub';

// Zustand state changes for the BKB desktop. Listing this package in the `bkbPlugins` option of
// `@bkbdev/core/babel` makes the Babel plugin wrap the app's `create` and `createStore` calls with
// `trackStore`; release builds never load it.
const plugin: BkbPlugin = {
  name: 'zustand',
  extend: () => ({ pluginProviders: [stateStoreProvider()] }),
};

export default plugin;
