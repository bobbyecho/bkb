import { createElement } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { createLogger } from './index';
import { createReactNativeInspector } from './inspector-native';
import type { Logger, LoggerConfig } from './types';

export type AutoConfig = Omit<LoggerConfig, 'inspector' | 'reload'>;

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
}

let started: Logger | undefined;

// One-call development setup: logger, element inspector with an automatic root view,
// and Refresh through DevSettings. Import it before the app registers its component:
//
//   import * as ReactNative from 'react-native';
//   import { startBkb } from '@bkb/core/auto';
//   import configuration from './bkb.local.json';
//   startBkb(configuration, ReactNative);
//
// Production builds stay inert through the same __DEV__ guard as createLogger. The root
// wrapper replaces any AppRegistry wrapper provider the app set before this call.
export function startBkb(configuration: AutoConfig, native: AutoNative): Logger {
  if (started) return started;
  let root: unknown;
  const enabled = configuration.enabled;
  const inspector = createReactNativeInspector({
    enabled,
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
    ...configuration,
    enabled,
    inspector,
    reload: () => native.DevSettings.reload(),
  });
  return started;
}
