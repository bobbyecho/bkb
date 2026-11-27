import { createElement } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { createLogger } from './index';
import type { AndroidNetworkBridge } from './network/android';
import { createReactNativeInspector } from './inspector-native';
import { readBundleOrigin } from './bundle-origin';
import { resolveConnection } from './configuration';
import type { ConnectionOptions, Logger, LoggerExtras } from './types';

// The parts of the app's own react-native module this entry uses. The app passes its
// module in, so the SDK never resolves or bundles react-native itself.
interface RootViewProps {
  ref: (node: unknown) => void;
  collapsable: boolean;
  style: { flex: number };
  children?: ReactNode;
}
export interface AutoNative {
  AppRegistry: {
    setWrapperComponentProvider(provider: () => ComponentType<{ children?: ReactNode }>): void;
  };
  DevSettings: { reload(reason?: string): void };
  View: ComponentType<RootViewProps>;
  Platform?: { OS: string };
  PixelRatio?: { get(): number };
  // Present for the Android debug network bridge (it is absent elsewhere).
  NativeModules?: { BKBNetwork?: AndroidNetworkBridge; SourceCode?: unknown };
  DeviceEventEmitter?: {
    addListener(name: string, listener: (event: unknown) => void): { remove(): void };
  };
}

let started: Logger | undefined;

function originOf(native: AutoNative): { bundleOrigin?: string } {
  const origin = readBundleOrigin(native.NativeModules?.SourceCode);
  return origin ? { bundleOrigin: origin } : {};
}

export interface StartOptions extends ConnectionOptions {
  // Both default to on; a plugin list entry or the Babel options can switch them off.
  inspector?: boolean;
  reload?: boolean;
  // Logger settings contributed by plugins, merged after the configuration.
  extend?: LoggerExtras;
}

// One-call development setup: logger, element inspector with an automatic root view,
// and Reload through DevSettings. `@bkbdev/core/register` calls it; call it yourself only when
// you manage the setup explicitly (pass `config` when the Babel plugin cannot find the file).
// Production builds stay inert through the same __DEV__ guard as createLogger. The root
// wrapper replaces any AppRegistry wrapper provider the app set before this call.
export function startBkb(native: AutoNative, options: StartOptions = {}): Logger {
  if (started) return started;
  let root: unknown;
  const enabled = resolveConnection(options).enabled;
  const inspector = createReactNativeInspector({
    enabled: enabled && options.inspector !== false,
    root: () => root,
    native: () => native,
  });
  if (inspector.enabled)
    native.AppRegistry.setWrapperComponentProvider(
      () =>
        function BkbRoot({ children }: { children?: ReactNode }): ReactNode {
          return createElement(
            native.View,
            {
              ref: (node: unknown) => {
                root = node;
              },
              collapsable: false,
              style: { flex: 1 },
            },
            children,
          );
        },
    );
  started = createLogger({
    ...(options.config ? { config: options.config } : {}),
    ...options.extend,
    ...originOf(native),
    enabled,
    ...(inspector.enabled ? { inspector } : {}),
    ...(options.reload === false ? {} : { reload: () => native.DevSettings.reload() }),
  });
  return started;
}
