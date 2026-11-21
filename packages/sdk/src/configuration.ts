import type { LoggerConfig } from './types';
export function safeTags(tags: Record<string, string> | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of Object.keys(tags ?? {}).slice(0, 20)) {
    if (['__proto__', 'constructor', 'prototype'].indexOf(key) !== -1) continue;
    try {
      const value = tags?.[key];
      if (typeof value !== 'string') continue;
      result[key.slice(0, 128)] =
        /authorization|cookie|password|passwd|secret|token|api[-_]?key|credential/i.test(key)
          ? '[redacted]'
          : value.slice(0, 512);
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
