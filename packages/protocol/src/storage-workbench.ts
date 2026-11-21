import { z } from 'zod';
export { sensitiveStorageKey, storagePreview } from './storage-privacy';
import {
  STORAGE_MAX_KEYS,
  STORAGE_PAGE_SIZE,
  STORAGE_READ_BATCH,
  STORAGE_PREVIEW_CHARACTERS,
} from './storage-provider';
const id = z.string().min(1).max(256);
export const storageIdentitySchema = z.strictObject({
  workspaceId: id,
  targetId: id,
  runtimeInstanceId: id,
  providerInstanceId: id,
});
export const storageProviderSchema = z.strictObject({
  id,
  namespace: id,
  version: id,
  instanceId: id,
  enumeration: z.enum(['native-all-keys', 'provider-paged']),
});
export const storageSessionSchema = z.strictObject({
  scope: storageIdentitySchema,
  provider: storageProviderSchema,
  status: z.enum(['connected', 'disconnected']),
  reason: z.string().max(256),
});
export const storageDataSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('keys'),
    listingId: id,
    keys: z
      .array(z.strictObject({ id, label: z.string().max(256), redacted: z.boolean() }))
      .max(STORAGE_PAGE_SIZE),
    nextCursor: id.optional(),
    truncated: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal('values'),
    listingId: id,
    values: z
      .array(
        z.discriminatedUnion('status', [
          z.strictObject({
            keyId: id,
            status: z.literal('found'),
            preview: z.strictObject({
              text: z.string().max(STORAGE_PREVIEW_CHARACTERS),
              format: z.enum(['text', 'json']),
              redacted: z.boolean(),
              truncated: z.boolean(),
            }),
          }),
          z.strictObject({ keyId: id, status: z.literal('missing') }),
          z.strictObject({
            keyId: id,
            status: z.literal('unavailable'),
            reason: z.string().max(256),
          }),
        ]),
      )
      .max(STORAGE_READ_BATCH),
  }),
]);
export const storageActionSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('state'), workspaceId: id }),
  z.strictObject({
    operation: z.literal('keys'),
    scope: storageIdentitySchema,
    requestId: id,
    cursor: id.optional(),
    listingId: id.optional(),
  }),
  z.strictObject({
    operation: z.literal('values'),
    scope: storageIdentitySchema,
    requestId: id,
    listingId: id,
    keyIds: z
      .array(id)
      .min(1)
      .max(STORAGE_READ_BATCH)
      .refine((ids) => new Set(ids).size === ids.length),
  }),
  z.strictObject({ operation: z.literal('cancel'), scope: storageIdentitySchema, requestId: id }),
]);
export const storageResultSchema = z.strictObject({
  sessions: z.array(storageSessionSchema).max(16),
  data: storageDataSchema.optional(),
});
export const storageReplySchema = z
  .strictObject({
    type: z.literal('storage-result'),
    version: z.literal(1),
    requestId: id,
    scope: storageIdentitySchema,
    data: storageDataSchema.optional(),
    error: z.literal('Storage provider could not complete this read.').optional(),
  })
  .refine((reply) => !!reply.data !== !!reply.error);
export type StorageAction = z.infer<typeof storageActionSchema>;
export type StorageSession = z.infer<typeof storageSessionSchema>;
export type StorageResult = z.infer<typeof storageResultSchema>;
export const STORAGE_RETAINED_KEY_LIMIT = STORAGE_MAX_KEYS;
