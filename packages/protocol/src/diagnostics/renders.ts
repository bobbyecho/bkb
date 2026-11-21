import { z } from 'zod';
import {
  diagnosticCountSchema,
  diagnosticIdSchema,
  diagnosticReasonSchema,
  valuePreviewSchema,
} from './common';

const overlaySchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('off') }),
  z.strictObject({
    mode: z.enum(['outline', 'flash']),
    bindingId: diagnosticIdSchema,
    holdMs: z.number().int().min(50).max(2000),
  }),
]);
export const rendersCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({
    operation: z.literal('renders.start'),
    baselineId: diagnosticIdSchema,
    overlay: overlaySchema,
  }),
  z.strictObject({ operation: z.literal('renders.stop') }),
  z.strictObject({
    operation: z.literal('renders.reset-baseline'),
    baselineId: diagnosticIdSchema,
  }),
]);
const renderCauseSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.enum(['props', 'state', 'hooks', 'context']),
    confidence: z.literal('observed'),
  }),
  z.strictObject({
    kind: z.literal('parent'),
    confidence: z.literal('possible'),
    parentInstanceId: diagnosticIdSchema,
  }),
  z.strictObject({ kind: z.literal('unknown'), reason: diagnosticReasonSchema }),
]);
export const renderEventSchema = z.discriminatedUnion('kind', [
  z
    .strictObject({
      kind: z.literal('renders.committed'),
      baselineId: diagnosticIdSchema,
      instanceId: diagnosticIdSchema,
      displayName: diagnosticIdSchema,
      phase: z.enum(['mount', 'update']),
      renderCount: diagnosticCountSchema,
      mountCount: diagnosticCountSchema,
      causes: z.array(renderCauseSchema).min(1).max(16),
      changes: z
        .array(
          z.strictObject({
            category: z.enum(['props', 'state', 'hooks', 'context']),
            field: diagnosticIdSchema,
            comparison: z.enum(['value-changed', 'reference-only']),
            before: valuePreviewSchema,
            after: valuePreviewSchema,
          }),
        )
        .max(50),
      truncated: z.boolean(),
      backend: diagnosticIdSchema.optional(),
      rendererId: diagnosticIdSchema.optional(),
      source: z
        .strictObject({
          file: z.string().min(1).max(4096),
          line: z.number().int().positive(),
          column: z.number().int().positive(),
          basis: z.enum(['babel-metadata', 'react-debug-source']),
        })
        .optional(),
    })
    .refine(
      (event) => (event.phase === 'mount' ? event.renderCount === 0 : event.renderCount > 0),
      'Mounts are separate from committed re-render counts',
    ),
  z.strictObject({
    kind: z.literal('renders.unmounted'),
    baselineId: diagnosticIdSchema,
    instanceId: diagnosticIdSchema,
  }),
]);
