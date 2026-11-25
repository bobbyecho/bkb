import type { BkbConfig, ConnectionOptions, LoggerConfig, LoggerOptions } from './types';
import { isSensitiveKey } from '../../protocol/src/sensitive-key';
import { DEFAULT_SDK_ENDPOINT } from '../../protocol/src/bkb-config';

declare const global: { __BKB_CONFIG_V1__?: { value: BkbConfig | null } };
declare const __DEV__: boolean | undefined;

// `@bkb/core/register` publishes the project's configuration here (null when this machine is
// not paired), so entry points can run without being handed it. Absent means register never ran.
let localHolder: { value: BkbConfig | null } | undefined;
export function publishConfig(config: BkbConfig | null): void {
  if (typeof global === 'undefined') localHolder = { value: config };
  else global.__BKB_CONFIG_V1__ = { value: config };
}
function published(): { value: BkbConfig | null } | undefined {
  return typeof global === 'undefined' ? localHolder : global.__BKB_CONFIG_V1__;
}

// What every entry point sees when there is no configuration: a disabled connection.
const DISABLED: LoggerConfig = {
  enabled: false,
  projectId: '',
  connection: { endpoint: '', token: '' },
  app: { id: '' },
};

let warned = false;
function warnMissing(): void {
  if (warned || typeof __DEV__ === 'undefined' || !__DEV__) return;
  warned = true;
  console.warn(
    '[BKB] No configuration found. Import "@bkb/core/register" first in your entry file (it ' +
      'reads bkb.config.json from the project root), or pass { config } yourself.',
  );
}

// The connection settings for an entry point: the explicit `config`, else the project's
// bkb.config.json published by register. A file without an endpoint reaches the desktop's
// default listener.
export function resolveConnection(options: ConnectionOptions = {}): LoggerConfig {
  const config = options.config ?? published()?.value;
  if (!config) {
    if (!options.config && published() === undefined) warnMissing();
    return DISABLED;
  }
  return {
    enabled: options.enabled ?? true,
    projectId: config.projectId,
    connection: {
      endpoint: config.connection?.endpoint ?? DEFAULT_SDK_ENDPOINT,
      token: config.token,
    },
    app: config.app,
  };
}

// Storage, Images and Assets connect beside the app as their own runtimes, named "<app> Images".
export function resolveCompanion(options: ConnectionOptions, suffix: string): LoggerConfig {
  const base = resolveConnection(options);
  return { ...base, app: { ...base.app, name: (base.app.name ?? base.app.id) + suffix } };
}

export function resolveLogger(options: LoggerOptions = {}): LoggerConfig {
  const base = resolveConnection(options);
  return {
    ...base,
    ...(options.inspector ? { inspector: options.inspector } : {}),
    ...(options.renders ? { renders: options.renders } : {}),
    ...(options.pluginProviders ? { pluginProviders: options.pluginProviders } : {}),
    ...(options.reload ? { reload: options.reload } : {}),
    ...(options.runtimeMetadata ? { runtimeMetadata: options.runtimeMetadata } : {}),
    ...(options.bundleOrigin ? { bundleOrigin: options.bundleOrigin } : {}),
    ...(options.tags ? { tags: options.tags } : {}),
  };
}

export function safeTags(tags: Record<string, string> | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of Object.keys(tags ?? {}).slice(0, 20)) {
    if (['__proto__', 'constructor', 'prototype'].indexOf(key) !== -1) continue;
    try {
      const value = tags?.[key];
      if (typeof value !== 'string') continue;
      result[key.slice(0, 128)] = isSensitiveKey(key) ? '[redacted]' : value.slice(0, 512);
    } catch {
      /* A throwing tag must not interrupt the application. */
    }
  }
  return result;
}
export function snapshotConfig(config: LoggerConfig): LoggerConfig {
  const endpoint = config.connection.endpoint;
  if (!/^wss?:\/\/[^\s#]+$/.test(endpoint) || endpoint.length > 2048)
    throw new Error('Invalid SDK endpoint');
  for (const field of [config.projectId, config.app.id, config.connection.token])
    if (typeof field !== 'string' || !field.length || field.length > 256)
      throw new Error('Invalid SDK identity');
  return {
    ...config,
    connection: { endpoint, token: config.connection.token },
    app: {
      id: config.app.id,
      ...(config.app.name ? { name: config.app.name.slice(0, 256) } : {}),
      ...(config.app.version ? { version: config.app.version.slice(0, 256) } : {}),
    },
    tags: safeTags(config.tags),
    ...(config.runtimeMetadata ? { runtimeMetadata: { ...config.runtimeMetadata } } : {}),
  };
}
