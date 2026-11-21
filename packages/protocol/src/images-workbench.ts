import type { imageEventSchema } from './diagnostics/images';
import { z } from 'zod';
import {
  diagnosticIdSchema,
  runtimeScopeSchema,
  providerIdentitySchema,
} from './diagnostics/common';
import { imageSourceSchema, imageThumbnailSchema } from './diagnostics/images';

export const imageProviderSchema = providerIdentitySchema
  .extend({
    providerId: z.enum(['react-native-image', 'expo-image']),
    instrumentation: z.enum(['explicit-wrappers', 'babel-jsx']).optional(),
    coverage: z
      .array(z.enum(['lifecycle', 'dimensions', 'progress', 'cache']))
      .min(1)
      .max(4),
  })
  .refine((provider) => new Set(provider.coverage).size === provider.coverage.length);
export const imageLoadSchema = z.strictObject({
  id: diagnosticIdSchema,
  instanceId: diagnosticIdSchema,
  sourceRevision: z.number().int().nonnegative(),
  source: z.string().max(2048),
  sourceLocation: imageSourceSchema.optional(),
  thumbnail: imageThumbnailSchema.optional(),
  startedAtUnixMs: z.number().int().nonnegative(),
  outcome: z.enum(['loading', 'succeeded', 'failed', 'incomplete', 'cancelled']),
  reason: z.string().max(1024).optional(),
  durationMs: z.number().finite().nonnegative().optional(),
  naturalSize: z
    .strictObject({
      width: z.number().finite().nonnegative(),
      height: z.number().finite().nonnegative(),
    })
    .optional(),
  displaySize: z
    .strictObject({
      width: z.number().finite().nonnegative(),
      height: z.number().finite().nonnegative(),
    })
    .optional(),
  pixelRatio: z.number().finite().positive().max(8).optional(),
  loadedBytes: z.number().int().nonnegative().optional(),
  totalBytes: z.number().int().nonnegative().optional(),
  cache: z.enum(['memory', 'disk', 'network', 'other']).optional(),
});
export const imageSessionSchema = z.strictObject({
  scope: runtimeScopeSchema,
  provider: imageProviderSchema,
  status: z.enum(['idle', 'starting', 'active', 'stopping', 'disconnected', 'error']),
  reason: z.string().max(1024),
  captureId: diagnosticIdSchema.optional(),
  loads: z.array(imageLoadSchema).max(500),
  dropped: z.number().int().nonnegative(),
  droppedEvents: z.number().int().nonnegative().default(0),
});
export const imageSelectionSchema = z.strictObject({
  targetId: diagnosticIdSchema,
  providerInstanceId: diagnosticIdSchema,
});
export const imageActionSchema = imageSelectionSchema.extend({
  action: z.enum(['start', 'stop', 'clear']),
});
export type ImageLoad = z.infer<typeof imageLoadSchema>;
export type ImageSession = z.infer<typeof imageSessionSchema>;
export type ImageAction = z.infer<typeof imageActionSchema>;
export type ImageEvent = z.infer<typeof imageEventSchema>;
