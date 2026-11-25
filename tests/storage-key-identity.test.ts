import { describe, expect, it } from 'vitest';
import type { StorageKey } from '../packages/protocol/src/storage-provider';
import { keyIdentities } from '../apps/desktop/src/renderer/storage-key-identity';

const key = (id: string, label: string): StorageKey => ({ id, label });

describe('AsyncStorage key identity', () => {
  it('stays the same when the list is read again and the key ids change', () => {
    const first = keyIdentities([key('a-1', 'user'), key('a-2', 'auth.token')]);
    const second = keyIdentities([key('b-7', 'auth.token'), key('b-8', 'user')]);
    expect(first.get('a-1')).toBe(second.get('b-8'));
    expect(first.get('a-2')).toBe(second.get('b-7'));
  });
});
