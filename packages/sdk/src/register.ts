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
import { mergeCoverage } from './network/native-coverage';
import { createAsyncStorageProvider, createStorageDiagnostics } from './storage/index';
import type { ReadOnlyStorageProvider } from './storage/index';
import { startAssetRegistration } from './asset-registration';
import { publishConfig } from './configuration';
import { resolveProjectConfig } from './project-config';
import { runtimeEngine } from './runtime-engine';
import type { BkbProjectFile } from './project-config';
import type { AutoNative } from './auto';
import type { BkbConfig, Logger, LoggerExtras } from './types';
import type { ImageLoad, NetworkEvent } from '../../protocol/src/network-provider';

// What the Babel plugin (`@bkbdev/core/babel`) puts in place of __BKB_REGISTRATION__ while it
// compiles a development bundle: the project's configuration, the app's react-native
// module, the listed BKB plugins and the built-in feature switches. In any other build it
// puts `null`, and without the plugin the identifier stays undefined.
export interface BkbRegistration {
  config: BkbProjectFile | null;
  native: AutoNative;
  plugins: unknown[];
  // Libraries the listed plugins declare (`bkb.sqlite` in their package.json) that the project
  // has installed. Absent in a registration made by an older Babel plugin.
  libraries?: DetectedLibrary[];
  // AsyncStorage when the project has it installed; loaded lazily so a missing native module
  // cannot break app start.
  storage: { load: () => unknown; version: string } | null;
  // The bundler's asset registry; loaded lazily like storage.
  assetRegistry: { load: () => unknown } | null;
  options: {
    inspector: boolean;
    reload: boolean;
    console: boolean;
    network: boolean;
    nativeNetwork: boolean;
  };
}

export type { PluginProvider } from './types';

// A library the Babel plugin found for a BKB plugin. `load` requires it only when called.
export interface DetectedLibrary {
  package: string;
  version: string;
  load: () => unknown;
}

// A BKB plugin package's entry: logger settings it contributes before the logger exists.
export interface BkbPlugin {
  name: string;
  // `libraries` is missing when the plugin runs on a core older than the SQLite plugin.
  extend?: (context: {
    config: BkbConfig;
    native: AutoNative;
    libraries?: DetectedLibrary[];
  }) => LoggerExtras;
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
  const libraries = registration.libraries ?? [];
  const extend = plugins.reduce<LoggerExtras>(
    (merged, plugin) =>
      mergeExtras(merged, plugin.extend ? plugin.extend({ config, native, libraries }) : {}),
    { runtimeMetadata: { engine } },
  );
  const logger = startBkb(native, { config, ...registration.options, inspector, extend });
  if (registration.options.console) installConsoleCapture({ enabled: true, logger });
  if (registration.options.network)
    startNetwork(logger, native, registration.options.nativeNetwork);
  const storage = registration.storage ? startStorage(config, registration.storage) : false;
  const assets = registration.assetRegistry
    ? startAssetRegistration(registration.assetRegistry.load, { config })
    : false;
  const features = [
    inspector ? 'inspector' : '',
    registration.options.reload ? 'reload' : '',
    registration.options.console ? 'console' : '',
    registration.options.network ? 'network' : '',
    storage ? 'storage' : '',
    assets ? 'assets' : '',
    ...plugins.map((plugin) => plugin.name),
  ].filter(Boolean);
  say('info', 'active: ' + (features.join(', ') || 'logging'));
}

// JavaScript capture, plus the native one on Android debug builds. Coverage is reported once at
// start and again whenever the native side learns more (a lazily built image library).
function startNetwork(logger: Logger, native: AutoNative, nativeNetwork: boolean): void {
  const reporter = createNetworkReporter(logger);
  const sink = layeredNetworkSink(reporter.onEvent);
  const capture = installNetworkCapture({ enabled: true, onEvent: sink.javascript });
  const coverage = javascriptCoverage(capture);
  const report = (nativeApis: NetworkCoverage['apis']): void =>
    reporter.reportCoverage(mergeCoverage(coverage, nativeApis));
  const nativeCapture = nativeNetwork
    ? installNativeCapture(native, sink.native, reporter.onImageLoad, (update) =>
        report(update.apis),
      )
    : undefined;
  report(nativeCapture ? nativeCapture.apis : []);
}

// Android debug builds link a native OkHttp interceptor that reports requests React Native's
// networking module did not make (images, native libraries); the JS hook owns the others.
function installNativeCapture(
  native: AutoNative,
  onEvent: (event: NetworkEvent) => void,
  onImageLoad: (load: ImageLoad) => void,
  onCoverage: (coverage: NetworkCoverage) => void,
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
    onImageLoad,
    onCoverage,
  });
  return capture.status === 'installed' ? capture.coverage : undefined;
}

register();
