import { snapshotValue } from '@bkb/core/plugin';
import { readableStore } from './hub';
import { withoutFunctions } from './state-values';

function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && 'value' in descriptor ? (descriptor.value as unknown) : undefined;
  } catch {
    return undefined;
  }
}

function refused(reason: string): { outcome: 'refused'; reason: string } {
  return { outcome: 'refused', reason };
}

// Serves the one request BKB makes to the plugin: read the state a store holds now, without its
// actions, redacted and bounded like every other value that leaves the app.
export function handleStateCommand(command: unknown): unknown {
  const operation = field(command, 'operation');
  const storeId = field(command, 'storeId');
  if (operation !== 'read-state' || typeof storeId !== 'string' || !storeId || storeId.length > 256)
    return refused('The request was not understood.');
  const store = readableStore(storeId);
  if (!store) return refused('That store is not tracked.');
  try {
    const { data, truncated } = snapshotValue(withoutFunctions(store.getState()));
    return { outcome: 'data', data, truncated };
  } catch {
    return refused('The state could not be read.');
  }
}
