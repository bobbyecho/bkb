import { z } from 'zod';
import {
  diagnosticIdSchema,
  diagnosticReasonSchema,
  diagnosticPageRequestShape,
  diagnosticPageShape,
  MAX_DIAGNOSTIC_PAGE_ITEMS,
  valuePreviewSchema,
} from './common';

export const storageCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('storage.list-keys'), ...diagnosticPageRequestShape }),
  z.strictObject({
    operation: z.literal('storage.read-values'),
    keyIds: z
      .array(diagnosticIdSchema)
      .min(1)
      .max(MAX_DIAGNOSTIC_PAGE_ITEMS)
      .refine((keys) => new Set(keys).size === keys.length, 'Duplicate key identifiers'),
  }),
]);
const storageValueSchema = z.discriminatedUnion('status', [
  z.strictObject({
    keyId: diagnosticIdSchema,
    status: z.literal('found'),
    value: valuePreviewSchema,
  }),
  z.strictObject({ keyId: diagnosticIdSchema, status: z.literal('missing') }),
  z.strictObject({
    keyId: diagnosticIdSchema,
    status: z.literal('unavailable'),
    reason: diagnosticReasonSchema,
  }),
]);
export const storageResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('storage.keys'),
    namespace: diagnosticIdSchema,
    keys: z
      .array(z.strictObject({ keyId: diagnosticIdSchema, label: valuePreviewSchema }))
      .max(MAX_DIAGNOSTIC_PAGE_ITEMS),
    revision: diagnosticIdSchema.optional(),
    ...diagnosticPageShape,
  }),
  z.strictObject({
    kind: z.literal('storage.values'),
    values: z.array(storageValueSchema).max(MAX_DIAGNOSTIC_PAGE_ITEMS),
    revision: diagnosticIdSchema.optional(),
    truncated: z.boolean(),
  }),
]);
