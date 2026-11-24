import type { Target } from '@bkb/protocol';
export function sdkCapabilities(
  native: boolean,
  images: boolean,
  storage: boolean,
  renders = false,
  stateStores = false,
): NonNullable<Target['capabilities']> {
  return {
    console: { status: 'available', reason: 'Authenticated custom SDK events.' },
    images: {
      status: images ? 'limited' : 'unavailable',
      reason: images
        ? 'Declared provider coverage; transformed JSX or explicit wrappers only.'
        : 'Install the optional Images integration.',
    },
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
      status: stateStores ? 'available' : 'unavailable',
      reason: stateStores
        ? 'Zustand plugin registered; store updates arrive on a reserved channel.'
        : 'Install @bkb/plugin-zustand and list it in the Babel plugin options.',
    },
  };
}
