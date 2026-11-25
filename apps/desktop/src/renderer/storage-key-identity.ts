import type { StorageKey } from '@bkb/protocol/storage-provider';

// Key ids belong to one listing and change each time the list is read again (every few
// seconds), so a selection is remembered by the key's name.
export function keyIdentities(keys: StorageKey[]): Map<string, string> {
  return new Map(keys.map((key) => [key.id, 'key:' + key.label]));
}
