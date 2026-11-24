import { createId } from '../types';
import { isSensitiveKey } from '../../../protocol/src/sensitive-key';
import { storagePreview } from '../../../protocol/src/storage-privacy';
import { STORAGE_MAX_KEYS, STORAGE_PAGE_SIZE } from '../../../protocol/src/storage-provider';
import type {
  StorageData,
  StorageIntegration,
  StorageRead,
  StorageWireRequest,
} from '../../../protocol/src/storage-provider';

export class StorageListing {
  private listingId = '';
  private keys = new Map<string, string>();
  private cursors = new Map<string, string>();
  constructor(private readonly integration: StorageIntegration) {}
  async execute(command: StorageWireRequest): Promise<StorageData> {
    if (command.operation === 'keys') return this.list(command);
    if (command.listingId !== this.listingId || !command.keyIds?.length)
      throw new Error('Stale key listing.');
    const requested = command.keyIds.map((id) => {
      const key = this.keys.get(id);
      if (key === undefined) throw new Error('Unknown storage key.');
      return { id, key };
    });
    const readable = requested.filter(({ key }) => !isSensitiveKey(key));
    const values = readable.length
      ? await this.integration.provider.readValues(readable.map(({ key }) => key))
      : [];
    if (
      values.length > readable.length ||
      new Set(values.map((value) => value.key)).size !== values.length ||
      values.some((value) => !readable.some(({ key }) => key === value.key))
    )
      throw new Error('Invalid storage values.');
    const budget = Math.floor(8000 / requested.length);
    const result = requested.map(({ id, key }): StorageRead => {
      if (isSensitiveKey(key))
        return { keyId: id, status: 'found', preview: storagePreview(key, '') };
      const value = values.find((value) => value.key === key);
      if (value?.status === 'missing') return { keyId: id, status: 'missing' };
      if (value?.status !== 'found' || typeof value.value !== 'string')
        return {
          keyId: id,
          status: 'unavailable',
          reason: 'Value is unavailable from this provider.',
        };
      const preview = storagePreview(key, value.value);
      return {
        keyId: id,
        status: 'found',
        preview: {
          ...preview,
          text: preview.text.slice(0, budget),
          truncated: preview.truncated || preview.text.length > budget,
        },
      };
    });
    return { kind: 'values', listingId: this.listingId, values: result };
  }
  private async list(command: StorageWireRequest): Promise<StorageData> {
    let cursor: string | undefined;
    if (command.cursor) {
      if (command.listingId !== this.listingId) throw new Error('Stale key cursor.');
      cursor = this.cursors.get(command.cursor);
      if (cursor === undefined) throw new Error('Unknown key cursor.');
    } else {
      this.listingId = createId();
      this.keys.clear();
      this.cursors.clear();
    }
    const listingId = this.listingId;
    const page = await this.integration.provider.listKeys({
      ...(cursor === undefined ? {} : { cursor }),
      limit: STORAGE_PAGE_SIZE,
    });
    if (
      listingId !== this.listingId ||
      page.keys.length > STORAGE_PAGE_SIZE ||
      page.keys.some((key) => typeof key !== 'string' || key.length > 2048) ||
      typeof page.truncated !== 'boolean'
    )
      throw new Error('Invalid storage key page.');
    const keys = [];
    let truncated = page.truncated;
    for (const key of page.keys) {
      if (this.keys.size >= STORAGE_MAX_KEYS) {
        truncated = true;
        break;
      }
      if ([...this.keys.values()].indexOf(key) >= 0) throw new Error('Repeated storage key.');
      const id = createId();
      this.keys.set(id, key);
      const redacted = isSensitiveKey(key);
      keys.push({ id, label: redacted ? '[redacted key]' : key.slice(0, 128), redacted });
    }
    let nextCursor: string | undefined;
    if (page.nextCursor !== undefined && this.keys.size < STORAGE_MAX_KEYS) {
      if (typeof page.nextCursor !== 'string' || page.nextCursor.length > 2048)
        throw new Error('Invalid provider cursor.');
      nextCursor = createId();
      this.cursors.set(nextCursor, page.nextCursor);
    } else if (page.nextCursor !== undefined) truncated = true;
    return { kind: 'keys', listingId, keys, truncated, ...(nextCursor ? { nextCursor } : {}) };
  }
  dispose(): void {
    this.keys.clear();
    this.cursors.clear();
    this.listingId = '';
  }
}
