import type { PluginProvider } from '@bkbdev/core/register';
import { handleQueryCommand } from './commands';
import { droppedCacheEvents, onCacheEvent } from './hub';

// Hands the cache events to the logger: it sends each one on the `bkb.query-cache` channel and
// reports the plugin to BKB in its hello message.
export function queryCacheProvider(): PluginProvider {
  return {
    capability: 'queryCache',
    instanceId: 'react-query-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    subscribe: (listener) => onCacheEvent((event) => listener(event)),
    handleCommand: handleQueryCommand,
    droppedCount: droppedCacheEvents,
  };
}
