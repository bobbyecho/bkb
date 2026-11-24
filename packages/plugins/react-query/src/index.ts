import type { BkbPlugin } from '@bkb/core/register';
import { queryCacheProvider } from './provider';

export { trackQueryClient } from './track';
export { onCacheEvent, droppedCacheEvents, trackedClients } from './hub';
export type { TrackMeta } from '@bkb/core/plugin';

// React Query for the BKB desktop: the cache as it is now, and what happened to it. Listing this
// package in the `bkbPlugins` option of `@bkb/core/babel` makes the Babel plugin wrap the app's
// `new QueryClient(...)` calls with `trackQueryClient`; release builds never load it.
const plugin: BkbPlugin = {
  name: 'react-query',
  extend: () => ({ pluginProviders: [queryCacheProvider()] }),
};

export default plugin;
