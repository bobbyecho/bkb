import { z } from 'zod';

export const imageThumbnailSchema = z
  .string()
  .max(8192)
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/);

export const imageSourceSchema = z.strictObject({
  file: z
    .string()
    .min(1)
    .max(4096)
    .refine((file) => !file.includes('\0')),
  line: z.number().int().min(1).max(10000000),
  column: z.number().int().min(1).max(10000000),
});
import {
  diagnosticCountSchema,
  diagnosticIdSchema,
  diagnosticReasonSchema,
  valuePreviewSchema,
} from './common';

const imageLoadIdentityShape = {
  instanceId: diagnosticIdSchema,
  sourceRevision: diagnosticCountSchema,
  loadId: diagnosticIdSchema,
};
const dimensionsSchema = z.strictObject({
  width: z.number().finite().nonnegative(),
  height: z.number().finite().nonnegative(),
});
export const imagesCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('images.start') }),
  z.strictObject({ operation: z.literal('images.stop') }),
]);
export const imageEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('images.started'),
    ...imageLoadIdentityShape,
    source: valuePreviewSchema,
    sourceLocation: imageSourceSchema.optional(),
    thumbnail: imageThumbnailSchema.optional(),
  }),
  z
    .strictObject({
      kind: z.literal('images.progress'),
      ...imageLoadIdentityShape,
      loadedBytes: diagnosticCountSchema,
      totalBytes: diagnosticCountSchema.optional(),
    })
    .refine(
      (event) => event.totalBytes === undefined || event.loadedBytes <= event.totalBytes,
      'Loaded bytes exceed total bytes',
    ),
  z
    .strictObject({
      kind: z.literal('images.finished'),
      ...imageLoadIdentityShape,
      outcome: z.enum(['succeeded', 'failed', 'incomplete', 'cancelled']),
      reason: diagnosticReasonSchema.optional(),
      durationMs: z.number().finite().nonnegative().optional(),
      naturalSize: dimensionsSchema.optional(),
      displaySize: dimensionsSchema.optional(),
      pixelRatio: z.number().finite().positive().max(8).optional(),
      encodedBytes: diagnosticCountSchema.optional(),
      cache: z.enum(['memory', 'disk', 'network', 'other']).optional(),
    })
    .refine(
      (event) => event.outcome === 'succeeded' || event.reason !== undefined,
      'Unsuccessful loads require a reason',
    ),
]);
