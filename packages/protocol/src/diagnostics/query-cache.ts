import { z } from 'zod';
import {
  diagnosticCountSchema,
  diagnosticIdSchema,
  sourceLocationSchema,
  valuePreviewSchema,
} from './common';

// What the React Query plugin sends on the `bkb.query-cache` channel: the state of a query when
// it changes (a `row`), and the things that happened, in order.
export const queryRowSchema = z.strictObject({
  clientId: diagnosticIdSchema,
  queryId: z.string().min(1).max(512),
  key: z.string().max(256),
  status: z.enum(['fetching', 'paused', 'error', 'inactive', 'idle', 'stale', 'fresh']),
  observers: diagnosticCountSchema,
  fetchCount: diagnosticCountSchema,
  updatedAt: diagnosticCountSchema.nullable(),
  refetchable: z.boolean(),
  // Where the query client is created. It is not where the query is used.
  source: sourceLocationSchema.nullable(),
});

const base = { clientId: diagnosticIdSchema, timestamp: diagnosticCountSchema };

export const cacheEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...base, kind: z.literal('row'), row: queryRowSchema }),
  z.strictObject({
    ...base,
    kind: z.literal('query'),
    queryId: z.string().min(1).max(512),
    key: z.string().max(256),
    phase: z.enum(['fetch-started', 'succeeded', 'failed', 'invalidated', 'removed']),
    durationMs: diagnosticCountSchema.nullable(),
    error: z.string().max(256).nullable(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal('mutation'),
    mutationId: diagnosticCountSchema,
    name: z.string().max(256),
    phase: z.enum(['started', 'succeeded', 'failed']),
    variables: valuePreviewSchema.nullable(),
    durationMs: diagnosticCountSchema.nullable(),
    error: z.string().max(256).nullable(),
  }),
  z.strictObject({ ...base, kind: z.literal('focus') }),
  z.strictObject({ ...base, kind: z.literal('online') }),
  z.strictObject({
    ...base,
    kind: z.literal('request'),
    action: z.enum(['refetch', 'invalidate']),
    queryId: z.string().min(1).max(512),
    key: z.string().max(256),
  }),
]);
export type CacheEventPayload = z.infer<typeof cacheEventSchema>;
