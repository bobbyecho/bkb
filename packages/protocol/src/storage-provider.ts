export type {
  ReadOnlyStorageProvider,
  StorageKeyPage,
  StorageValue,
} from './diagnostics/storage-provider';
import type { ReadOnlyStorageProvider } from './diagnostics/storage-provider';

export const STORAGE_PAGE_SIZE = 50;
export const STORAGE_READ_BATCH = 20;
export const STORAGE_MAX_KEYS = 1000;
export const STORAGE_PREVIEW_CHARACTERS = 4000;
export interface StorageIntegration {
  provider: ReadOnlyStorageProvider;
  version: string;
  enumeration: 'native-all-keys' | 'provider-paged';
}
export interface StorageIdentity {
  workspaceId: string;
  targetId: string;
  runtimeInstanceId: string;
  providerInstanceId: string;
}
export interface StorageProviderInfo {
  id: string;
  namespace: string;
  version: string;
  instanceId: string;
  enumeration: StorageIntegration['enumeration'];
}
export interface StoragePreview {
  text: string;
  format: 'text' | 'json';
  redacted: boolean;
  truncated: boolean;
}
export interface StorageKey {
  id: string;
  label: string;
  redacted: boolean;
}
export type StorageRead =
  | { keyId: string; status: 'found'; preview: StoragePreview }
  | { keyId: string; status: 'missing' }
  | { keyId: string; status: 'unavailable'; reason: string };
export type StorageData =
  | {
      kind: 'keys';
      listingId: string;
      keys: StorageKey[];
      nextCursor?: string | undefined;
      truncated: boolean;
    }
  | { kind: 'values'; listingId: string; values: StorageRead[] };
export interface StorageWireRequest {
  type: 'storage-request';
  version: 1;
  requestId: string;
  scope: StorageIdentity;
  operation: 'keys' | 'values';
  cursor?: string | undefined;
  listingId?: string | undefined;
  keyIds?: string[] | undefined;
}
