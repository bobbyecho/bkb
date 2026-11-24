import type { BkbPlugin } from '@bkb/core/register';

export { trackStore } from './track';
export type { TrackMeta, TrackableStore } from './track';
export { onStoreUpdate, listStores, droppedUpdateCount } from './hub';

// Zustand state changes for the BKB desktop. Listing this package in the `bkbPlugins` option of
// `@bkb/core/babel` makes the Babel plugin wrap the app's `create` and `createStore` calls with
// `trackStore`; release builds never load it.
const plugin: BkbPlugin = { name: 'zustand' };

export default plugin;
