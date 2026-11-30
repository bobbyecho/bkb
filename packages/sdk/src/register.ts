import { startBkb } from './auto';
import { installConsoleCapture } from './console-capture';
import {
  createNetworkReporter,
  installAndroidNetworkCapture,
  installNetworkCapture,
  javascriptCoverage,
} from './network/index';
import type { NetworkCoverage } from './network/index';
import { layeredNetworkSink } from './network/dedupe';
import { createAsyncStorageProvider, createStorageDiagnostics } from './storage/index';
import type { ReadOnlyStorageProvider } from './storage/index';
import { startAssetRegistration } from './asset-registration';
import { createImageDiagnostics } from './images/index';
import { installAutomaticImages } from './images/automatic';
import { publishConfig } from './configuration';
import { resolveProjectConfig } from './project-config';
import { runtimeEngine } from './runtime-engine';
import type { BkbProjectFile } from './project-config';
import type { AutoNative } from './auto';
import type { BkbConfig, LoggerExtras } from './types';
import type { NetworkEvent } from '../../protocol/src/network-provider';

// What the Babel plugin (`@bkbdev/core/babel`) puts in place of __BKB_REGISTRATION__ while it
// compiles a development bundle: the project's configuration, the app's react-native
// module, the listed BKB plugins and the built-in feature switches. In any other build it
// puts `null`, and without the plugin the identifier stays undefined.
export interface BkbRegistration {
  config: BkbProjectFile | null;
  native: AutoNative;
  plugins: unknown[];
  // AsyncStorage when the project has it installed; loaded lazily so a missing native module
  // cannot break app start.
  storage: { load: () => unknown; version: string } | null;
  // Image components found in the project; the platform is added from the app at run time.
  // The bundler's asset registry; loaded lazily like storage.
  assetRegistry: { load: () => unknown } | null;
  images: Array<{ providerId: 'react-native-image' | 'expo-image'; version: string }> | null;
  options: {
    inspector: boolean;
    reload: boolean;
    console: boolean;
    network: boolean;
    nativeNetwork: boolean;
    images: boolean;
  };
}

export type { PluginProvider } from './types';

// A BKB plugin package's entry: logger settings it contributes before the logger exists.
export interface BkbPlugin {
  name: string;
  extend?: (context: { config: BkbConfig; native: AutoNative }) => LoggerExtras;
}

declare const __BKB_REGISTRATION__: BkbRegistration | null | undefined;
declare const __DEV__: boolean | undefined;

function say(level: 'info' | 'warn', message: string): void {
  console[level]('[BKB] ' + message);
}

// Later plugins override earlier ones, except provider lists, which add up.
function mergeExtras(merged: LoggerExtras, next: LoggerExtras): LoggerExtras {
  const providers = [...(merged.pluginProviders ?? []), ...(next.pluginProviders ?? [])];
  return { ...merged, ...next, ...(providers.length ? { pluginProviders: providers } : {}) };
}

function pluginsOf(registration: BkbRegistration): BkbPlugin[] {
  return registration.plugins.map((entry) => {
    const exported = entry as { default?: unknown } | null;
    return (exported && exported.default ? exported.default : entry) as BkbPlugin;
  });
}

// Read-only Storage as its own connection named "<app> Storage", like a manual setup would.
function startStorage(
  config: BkbConfig,
  storage: NonNullable<BkbRegistration['storage']>,
): boolean {
  try {
    const loaded = storage.load() as { default?: unknown } | null;
    const asyncStorage = (loaded && loaded.default ? loaded.default : loaded) as Parameters<
      typeof createAsyncStorageProvider
    >[0];
    const provider: ReadOnlyStorageProvider = createAsyncStorageProvider(
      asyncStorage,
      'Application',
    );
    createStorageDiagnostics(
      [{ provider, version: storage.version, enumeration: 'native-all-keys' }],
      {
        config,
        enabled: true,
      },
    );
    return true;
  } catch (error) {
    say(
      'warn',
      'Storage was not started: ' + (error instanceof Error ? error.message : 'unknown error'),
    );
    return false;
  }
}

// Image loads as their own connection named "<app> Images"; the Babel plugin routes the
// project's image components through it.
function startImages(config: BkbConfig, registration: BkbRegistration): boolean {
  const providers = registration.images;
  const native = registration.native;
  if (!providers || !native.Platform) return false;
  const platform = native.Platform.OS === 'ios' ? 'ios' : 'android';
  try {
    const images = createImageDiagnostics(
      providers.map((provider) => ({
        ...provider,
        platform,
        instrumentation: 'babel-jsx' as const,
      })),
      {
        config,
        enabled: true,
      },
    );
    const pixelRatio = native.PixelRatio ? native.PixelRatio.get() : undefined;
    installAutomaticImages(images, pixelRatio === undefined ? {} : { pixelRatio });
    return true;
  } catch (error) {
    say(
      'warn',
      'Images were not started: ' + (error instanceof Error ? error.message : 'unknown error'),
    );
    return false;
  }
}

function register(): void {
  if (typeof __BKB_REGISTRATION__ === 'undefined') {
    if (typeof __DEV__ !== 'undefined' && __DEV__)
      say(
        'warn',
        'BKB configuration was not injected. Add the "@bkbdev/core/babel" plugin to babel.config.js and restart Metro with --reset-cache.',
      );
    return;
  }
  const registration = __BKB_REGISTRATION__;
  if (!registration) {
    publishConfig(null);
    return;
  }
  const { native } = registration;
  const config = resolveProjectConfig(registration.config, native.Platform?.OS);
  publishConfig(config);
  if (!config) {
    say(
      'info',
      registration.config
        ? 'bkb.config.json names no application ID for this platform. Add android.id or ios.id.'
        : 'BKB does not know this project yet. Add the folder in BKB, or run `npx @bkbdev/cli import`.',
    );
    return;
  }
  const plugins = pluginsOf(registration);
  const engine = runtimeEngine();
  const inspector = registration.options.inspector && engine === 'hermes';
  const extend = plugins.reduce<LoggerExtras>(
    (merged, plugin) => mergeExtras(merged, plugin.extend ? plugin.extend({ config, native }) : {}),
    { runtimeMetadata: { engine } },
  );
  const logger = startBkb(native, { config, ...registration.options, inspector, extend });
  if (registration.options.console) installConsoleCapture({ enabled: true, logger });
  if (registration.options.network) {
    const reporter = createNetworkReporter(logger);
    const sink = layeredNetworkSink(reporter.onEvent);
    const capture = installNetworkCapture({ enabled: true, onEvent: sink.javascript });
    const coverage = javascriptCoverage(capture);
    const nativeCapture = registration.options.nativeNetwork
      ? installNativeCapture(native, sink.native)
      : undefined;
    reporter.reportCoverage(
      nativeCapture ? { ...coverage, apis: [...coverage.apis, ...nativeCapture.apis] } : coverage,
    );
  }
  const storage = registration.storage ? startStorage(config, registration.storage) : false;
  const images = registration.options.images ? startImages(config, registration) : false;
  const assets = registration.assetRegistry
    ? startAssetRegistration(registration.assetRegistry.load, { config })
    : false;
  const features = [
    inspector ? 'inspector' : '',
    registration.options.reload ? 'reload' : '',
    registration.options.console ? 'console' : '',
    registration.options.network ? 'network' : '',
    storage ? 'storage' : '',
    images ? 'images' : '',
    assets ? 'assets' : '',
    ...plugins.map((plugin) => plugin.name),
  ].filter(Boolean);
  say('info', 'active: ' + (features.join(', ') || 'logging'));
}

// Android debug builds link a native OkHttp interceptor that reports requests React Native's
// networking module did not make (images, native libraries); the JS hook owns the others.
function installNativeCapture(
  native: AutoNative,
  onEvent: (event: NetworkEvent) => void,
): NetworkCoverage | undefined {
  const bridge = native.NativeModules?.BKBNetwork;
  const emitter = native.DeviceEventEmitter;
  if (!bridge || !emitter) return undefined;
  const capture = installAndroidNetworkCapture({
    enabled: true,
    bridge,
    subscribe(receive) {
      const subscription = emitter.addListener('bkbNetwork', receive);
      return () => subscription.remove();
    },
    onEvent,
  });
  return capture.status === 'installed' ? capture.coverage : undefined;
}

register();
