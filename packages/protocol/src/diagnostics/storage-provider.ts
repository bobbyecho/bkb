export interface StorageKeyPage {
  keys: string[];
  nextCursor?: string;
  truncated: boolean;
  revision?: string;
}

export type StorageValue =
  | { key: string; status: 'found'; value: string }
  | { key: string; status: 'missing' }
  | { key: string; status: 'unavailable'; reason: string };

export interface ReadOnlyStorageProvider {
  id: string;
  namespace: string;
  listKeys(request: { cursor?: string; limit: number }): Promise<StorageKeyPage>;
  readValues(keys: ReadonlyArray<string>): Promise<ReadonlyArray<StorageValue>>;
}
