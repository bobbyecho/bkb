import type { PluginCapability, Target } from '@bkb/protocol';
export function sdkCapabilities(
  native: boolean,
  storage: boolean,
  renders = false,
  plugins: Partial<Record<PluginCapability, boolean>> = {},
): NonNullable<Target['capabilities']> {
  return {
    console: { status: 'available', reason: 'Authenticated custom SDK events.' },
    storage: {
      status: storage ? 'limited' : 'unavailable',
      reason: storage
        ? 'Declared read-only provider namespaces only.'
        : 'No Storage providers registered.',
    },
    nativeBinding: {
      status: native ? 'limited' : 'unavailable',
      reason: native
        ? 'Native log challenge supported; verify the selected device and process.'
        : 'Development native log bridge is unavailable; update SDK or use a native development runtime.',
    },
    nativeLogs: { status: 'unavailable', reason: 'A verified device/process binding is required.' },
    inspector: { status: 'unavailable', reason: 'Product inspector integration is not installed.' },
    network: { status: 'unavailable', reason: 'Network collector is not installed.' },
    reRenders: {
      status: renders ? 'limited' : 'unavailable',
      reason: renders
        ? 'Committed-work observer registered. On-device highlights require an optional overlay host and verified desktop device binding.'
        : 'No render observer registered.',
    },
    stateStores: {
      status: plugins.stateStores ? 'available' : 'unavailable',
      reason: plugins.stateStores
        ? 'Zustand plugin registered; store updates arrive on a reserved channel.'
        : 'Install @bkbdev/plugin-zustand and list it in the Babel plugin options.',
    },
    queryCache: {
      status: plugins.queryCache ? 'available' : 'unavailable',
      reason: plugins.queryCache
        ? 'React Query plugin registered; cache events arrive on a reserved channel.'
        : 'Install @bkbdev/plugin-react-query and list it in the Babel plugin options.',
    },
    sqlite: {
      status: plugins.sqlite ? 'available' : 'unavailable',
      reason: plugins.sqlite
        ? 'SQLite plugin registered; database events arrive on a reserved channel.'
        : 'Install @bkbdev/plugin-sqlite and list it in the Babel plugin options.',
    },
  };
}
