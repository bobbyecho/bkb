import { startBkb } from './auto';
import type { AutoConfig, AutoNative } from './auto';
import type { LoggerConfig } from './types';

// What the Babel plugin (`@bkb/core/babel`) puts in place of __BKB_REGISTRATION__ while it
// compiles a development bundle: the project's configuration, the app's react-native
// module, the listed BKB plugins and the built-in feature switches. In any other build it
// puts `null`, and without the plugin the identifier stays undefined.
export interface BkbRegistration {
  config: AutoConfig | null;
  native: AutoNative;
  plugins: unknown[];
  options: { inspector: boolean; reload: boolean };
}

// A BKB plugin package's entry: logger settings it contributes before the logger exists.
export interface BkbPlugin {
  name: string;
  extend?: (context: { config: AutoConfig; native: AutoNative }) => Partial<LoggerConfig>;
}

declare const __BKB_REGISTRATION__: BkbRegistration | null | undefined;
declare const __DEV__: boolean | undefined;

function say(level: 'info' | 'warn', message: string): void {
  // eslint-disable-next-line no-console
  console[level]('[BKB] ' + message);
}

function pluginsOf(registration: BkbRegistration): BkbPlugin[] {
  return registration.plugins.map((entry) => {
    const exported = entry as { default?: unknown } | null;
    return (exported && exported.default ? exported.default : entry) as BkbPlugin;
  });
}

function register(): void {
  if (typeof __BKB_REGISTRATION__ === 'undefined') {
    if (typeof __DEV__ !== 'undefined' && __DEV__)
      say(
        'warn',
        'BKB configuration was not injected. Add the "@bkb/core/babel" plugin to babel.config.js and restart Metro with --reset-cache.',
      );
    return;
  }
  const registration = __BKB_REGISTRATION__;
  if (!registration) return;
  const { config, native } = registration;
  if (!config) {
    say(
      'info',
      'This machine is not paired. Connect the project in BKB to create bkb.config.json.',
    );
    return;
  }
  const plugins = pluginsOf(registration);
  const extend = plugins.reduce<Partial<LoggerConfig>>(
    (merged, plugin) => ({
      ...merged,
      ...(plugin.extend ? plugin.extend({ config, native }) : {}),
    }),
    {},
  );
  startBkb(config, native, { ...registration.options, extend });
  const features = [
    registration.options.inspector ? 'inspector' : '',
    registration.options.reload ? 'reload' : '',
    ...plugins.map((plugin) => plugin.name),
  ].filter(Boolean);
  say('info', 'active: ' + (features.join(', ') || 'logging'));
}

register();
