import type { StorageIdentity, StorageWireRequest } from '../../../protocol/src/storage-provider';
export function sameStorageIdentity(first: StorageIdentity, second: StorageIdentity): boolean {
  return (
    first.workspaceId === second.workspaceId &&
    first.targetId === second.targetId &&
    first.runtimeInstanceId === second.runtimeInstanceId &&
    first.providerInstanceId === second.providerInstanceId
  );
}
export function storageIdentity(input: unknown): StorageIdentity | undefined {
  if (typeof input !== 'object' || input === null) return;
  if (
    !('workspaceId' in input) ||
    typeof input.workspaceId !== 'string' ||
    !('targetId' in input) ||
    typeof input.targetId !== 'string' ||
    !('runtimeInstanceId' in input) ||
    typeof input.runtimeInstanceId !== 'string' ||
    !('providerInstanceId' in input) ||
    typeof input.providerInstanceId !== 'string'
  )
    return;
  return {
    workspaceId: input.workspaceId,
    targetId: input.targetId,
    runtimeInstanceId: input.runtimeInstanceId,
    providerInstanceId: input.providerInstanceId,
  };
}
export function storageCommand(input: unknown): StorageWireRequest | undefined {
  if (
    typeof input !== 'object' ||
    input === null ||
    !('type' in input) ||
    input.type !== 'storage-request' ||
    !('version' in input) ||
    input.version !== 1 ||
    !('scope' in input) ||
    !('requestId' in input) ||
    typeof input.requestId !== 'string' ||
    input.requestId.length > 256 ||
    !('operation' in input)
  )
    return;
  const scope = storageIdentity(input.scope);
  if (!scope) return;
  const base = {
    type: 'storage-request' as const,
    version: 1 as const,
    scope,
    requestId: input.requestId,
  };
  if (input.operation === 'keys') {
    if ('cursor' in input && (typeof input.cursor !== 'string' || input.cursor.length > 256))
      return;
    if ('listingId' in input && typeof input.listingId !== 'string') return;
    return {
      ...base,
      operation: 'keys',
      ...('cursor' in input && typeof input.cursor === 'string' ? { cursor: input.cursor } : {}),
      ...('listingId' in input && typeof input.listingId === 'string'
        ? { listingId: input.listingId }
        : {}),
    };
  }
  if (
    input.operation !== 'values' ||
    !('listingId' in input) ||
    typeof input.listingId !== 'string' ||
    !('keyIds' in input) ||
    !Array.isArray(input.keyIds)
  )
    return;
  const ids: unknown[] = input.keyIds;
  if (
    !ids.length ||
    ids.length > 20 ||
    !ids.every((id): id is string => typeof id === 'string' && id.length <= 256)
  )
    return;
  return { ...base, operation: 'values', listingId: input.listingId, keyIds: ids };
}
