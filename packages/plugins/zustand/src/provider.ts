import type { PluginProvider } from '@bkbdev/core/register';
import { handleStateCommand } from './commands';
import { droppedUpdateCount, onStoreUpdate } from './hub';

// Hands the store updates to the logger: it sends each one on the `bkb.state-stores` channel
// and reports the plugin to BKB in its hello message.
export function stateStoreProvider(): PluginProvider {
  return {
    capability: 'stateStores',
    instanceId: 'zustand-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    subscribe: (listener) => onStoreUpdate((update) => listener(update)),
    handleCommand: handleStateCommand,
    droppedCount: droppedUpdateCount,
  };
}
