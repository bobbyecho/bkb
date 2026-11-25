import type { StorageKey } from '@bkb/protocol/storage-provider';

// Key ids belong to one listing and change each time the list is read again (every few
// seconds), so a selection is remembered by the key's name; redacted keys, whose names are
// hidden, by their position among the redacted ones.
export function keyIdentities(keys: StorageKey[]): Map<string, string> {
  let redacted = 0;
  return new Map(
    keys.map((key) => [key.id, key.redacted ? 'redacted:' + redacted++ : 'key:' + key.label]),
  );
}
