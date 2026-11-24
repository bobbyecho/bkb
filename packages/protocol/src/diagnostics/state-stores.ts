import { z } from 'zod';
import { diagnosticCountSchema, diagnosticIdSchema, valuePreviewSchema } from './common';

// One update of a Zustand store as the plugin sends it on the `bkb.state-stores` channel. The
// limit of twelve changes matches the SDK serializer, which keeps 200 nodes per payload.
export const MAX_STORE_UPDATE_CHANGES = 12;

const changeSchema = z.strictObject({
  path: z.string().max(256),
  kind: z.enum(['changed', 'added', 'removed']),
  before: valuePreviewSchema.nullable(),
  after: valuePreviewSchema.nullable(),
});

export const storeUpdateSchema = z.strictObject({
  storeId: diagnosticIdSchema,
  store: diagnosticIdSchema,
  action: diagnosticIdSchema,
  duringAsyncAction: z.boolean(),
  changes: z.array(changeSchema).max(MAX_STORE_UPDATE_CHANGES),
  omittedChanges: diagnosticCountSchema,
  timestamp: diagnosticCountSchema,
  source: z
    .strictObject({
      file: z.string().min(1).max(4096),
      line: z.number().int().positive(),
      column: z.number().int().positive(),
    })
    .nullable(),
});
export type StoreUpdatePayload = z.infer<typeof storeUpdateSchema>;
