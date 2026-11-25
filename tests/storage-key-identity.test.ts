import { describe, expect, it } from 'vitest';
import type { StorageKey } from '../packages/protocol/src/storage-provider';
import { keyIdentities } from '../apps/desktop/src/renderer/storage-key-identity';

const key = (id: string, label: string, redacted = false): StorageKey => ({ id, label, redacted });

describe('AsyncStorage key identity', () => {
  it('stays the same when the list is read again and the key ids change', () => {
    const first = keyIdentities([key('a-1', 'user'), key('a-2', 'cart')]);
    const second = keyIdentities([key('b-7', 'cart'), key('b-8', 'user')]);
    expect(first.get('a-1')).toBe(second.get('b-8'));
    expect(first.get('a-2')).toBe(second.get('b-7'));
  });

  it('tells redacted keys apart by their position, since their names are hidden', () => {
    const identities = keyIdentities([
      key('1', '[redacted key]', true),
      key('2', 'plain'),
      key('3', '[redacted key]', true),
    ]);
    expect(new Set(identities.values()).size).toBe(3);
    expect(identities.get('1')).not.toBe(identities.get('3'));
  });
});
