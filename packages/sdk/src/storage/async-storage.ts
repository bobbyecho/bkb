import { STORAGE_MAX_KEYS, STORAGE_READ_BATCH } from '../../../protocol/src/storage-provider';
import type { ReadOnlyStorageProvider, StorageValue } from '../../../protocol/src/storage-provider';

interface KeyEnumeration {
  getAllKeys(): Promise<ReadonlyArray<string>>;
}
type AsyncStorageReader = KeyEnumeration &
  (
    | { multiGet(keys: string[]): Promise<ReadonlyArray<readonly [string, string | null]>> }
    | { getMany(keys: string[]): Promise<Record<string, string | null>> }
  );
export function createAsyncStorageProvider(
  storage: AsyncStorageReader,
  namespace = 'AsyncStorage',
): ReadOnlyStorageProvider {
  let keys: string[] = [];
  let truncated = false;
  return {
    id: 'async-storage',
    namespace,
    listKeys: async ({ cursor, limit }) => {
      if (!Number.isInteger(limit) || limit < 1 || limit > 50)
        throw new Error('Invalid key page limit.');
      if (!cursor) {
        const all = await storage.getAllKeys();
        truncated = all.length > STORAGE_MAX_KEYS;
        keys = all.slice(0, STORAGE_MAX_KEYS).sort();
      }
      const offset = cursor === undefined ? 0 : Number(cursor);
      if (!Number.isInteger(offset) || offset < 0 || offset > keys.length)
        throw new Error('Invalid key cursor.');
      const next = offset + limit;
      return {
        keys: keys.slice(offset, next),
        truncated,
        ...(next < keys.length ? { nextCursor: String(next) } : {}),
      };
    },
    readValues: async (requested) => {
      if (requested.length > STORAGE_READ_BATCH)
        throw new Error('Storage read batch exceeds its limit.');
      let pairs: ReadonlyArray<readonly [string, string | null]>;
      if ('multiGet' in storage) pairs = await storage.multiGet(requested.slice());
      else {
        const values = await storage.getMany(requested.slice());
        pairs = Object.keys(values).map((key) => [key, values[key] ?? null]);
      }
      const values = new Map(pairs);
      return requested.map((key): StorageValue => {
        const value = values.get(key);
        return value === null || value === undefined
          ? { key, status: 'missing' }
          : { key, status: 'found', value };
      });
    },
  };
}
