import { z } from 'zod';
import type { LogEvent, Target } from './models';
import { attachImageLoads } from './network-image';
import {
  NETWORK_HEADER_NAME_MAX,
  NETWORK_HEADER_VALUE_MAX,
  NETWORK_MAX_HEADERS,
  NETWORK_ERROR_MAX,
  NETWORK_MAX_REDIRECTS,
} from './network-provider';
import type { ImageLoad, NetworkEvent, NetworkRow } from './network-provider';
export { isImageRow } from './network-image';
export const NETWORK_CHANNEL = 'bkb.network';
export const IMAGE_LOAD_EVENT = 'image-load';
const body = z.object({
  state: z.enum(['captured', 'omitted']),
  reason: z.string().max(256),
  value: z.json().optional(),
  size: z.number().int().nonnegative().optional(),
  truncated: z.boolean().optional(),
  bodyId: z.string().min(1).max(64).optional(),
});
const headers = z
  .record(z.string().max(NETWORK_HEADER_NAME_MAX), z.string().max(NETWORK_HEADER_VALUE_MAX))
  .refine((value) => Object.keys(value).length <= NETWORK_MAX_HEADERS, 'Too many headers');
const data = z.object({ headers, body });
const positiveInteger = z.number().int().positive().max(1000000);
const imageSize = z.object({ width: positiveInteger, height: positiveInteger });
export const imageDetailsSchema = z.object({
  mime: z.string().max(128).optional(),
  format: z
    .enum(['jpeg', 'png', 'gif', 'webp', 'avif', 'heic', 'bmp', 'svg', 'unknown'])
    .optional(),
  width: positiveInteger.optional(),
  height: positiveInteger.optional(),
  animated: z.boolean().optional(),
  hasAlpha: z.boolean().optional(),
});
// What an image library reported for one load; see `attachImageLoads` for how it is used.
export const imageLoadSchema = z.object({
  kind: z.literal('image-load'),
  url: z.string().max(2048),
  startedAt: z.number().finite(),
  endedAt: z.number().finite(),
  library: z.object({
    id: z.enum(['fresco', 'glide', 'coil', 'picasso', 'other']),
    version: z.string().max(64).optional(),
  }),
  target: imageSize.optional(),
  decoded: imageSize.extend({ bytes: z.number().int().nonnegative() }).optional(),
  error: z.string().max(512).optional(),
});
const base = z.object({
  version: z.literal(1),
  requestId: z.string().min(1).max(256),
  transport: z.enum(['fetch', 'xhr', 'android-okhttp']),
  timestamp: z.number().finite(),
  method: z.string().max(32),
  url: z.string().max(2048),
  request: data.optional(),
  hint: z.literal('image').optional(),
});
export const networkEventSchema = z.discriminatedUnion('phase', [
  base.extend({ phase: z.literal('start') }),
  base.extend({
    phase: z.literal('end'),
    outcome: z.enum(['response', 'error', 'abort', 'timeout', 'interrupted']),
    boundary: z.enum(['headers', 'load', 'none']),
    status: z.number().int().min(0).max(599).optional(),
    durationMs: z.number().finite().nonnegative().optional(),
    response: data.optional(),
    responseUrl: z.string().max(2048).optional(),
    redirected: z.boolean().optional(),
    bytes: z.number().int().nonnegative().optional(),
    ttfbMs: z.number().finite().nonnegative().optional(),
    protocol: z.string().max(32).optional(),
    redirects: z
      .array(z.object({ url: z.string().max(2048), status: z.number().int().min(0).max(599) }))
      .max(NETWORK_MAX_REDIRECTS)
      .optional(),
    httpCache: z.enum(['network', 'cache', 'conditional']).optional(),
    image: imageDetailsSchema.optional(),
    error: z.string().max(NETWORK_ERROR_MAX).optional(),
  }),
]);
export const networkCoverageSchema = z.object({
  mode: z.enum(['javascript', 'android-okhttp']),
  apis: z
    .array(
      z.object({
        api: z.string().max(64),
        status: z.enum(['available', 'unavailable', 'unverified']),
        reason: z.string().max(512),
      }),
    )
    .max(16),
});
export type NetworkCoverage = z.infer<typeof networkCoverageSchema>;
export interface NetworkRows {
  rows: NetworkRow[];
  coverage?: NetworkCoverage;
  // Image library reports that matched no request: cache hits, or clients without the interceptor.
  unmatchedLoads: number;
}
export function networkRows(events: LogEvent[], target: Target): NetworkRows {
  const rows = new Map<string, NetworkRow>();
  const loads: ImageLoad[] = [];
  let coverage: NetworkCoverage | undefined;
  for (const event of events) {
    if (
      event.source !== 'sdk' ||
      event.channel !== NETWORK_CHANNEL ||
      event.workspaceId !== target.workspaceId ||
      event.targetId !== target.id ||
      event.runtimeInstanceId !== target.runtimeInstanceId
    )
      continue;
    if (event.name === 'coverage') {
      const parsed = networkCoverageSchema.safeParse(event.payload);
      if (parsed.success) coverage = parsed.data;
      continue;
    }
    if (event.name === IMAGE_LOAD_EVENT) {
      const load = imageLoadSchema.safeParse(event.payload);
      if (load.success) loads.push(load.data);
      continue;
    }
    const parsed = networkEventSchema.safeParse(event.payload);
    if (!parsed.success) continue;
    const message: NetworkEvent = parsed.data;
    const row = rows.get(message.requestId) ?? {
      id: message.requestId,
      latest: message,
      status: 'Pending',
    };
    row.latest = message;
    if (message.phase === 'start') row.start ??= message;
    if (message.phase === 'end') {
      row.end ??= message;
      row.status =
        message.outcome === 'response' ? String(message.status ?? 'Response') : message.outcome;
    }
    if (!row.start) row.status = row.end ? row.status + ' (partial)' : 'Partial history';
    if (!row.end && target.status !== 'connected') row.status = 'Disconnected';
    rows.set(row.id, row);
  }
  const unmatchedLoads = attachImageLoads([...rows.values()], loads);
  return {
    rows: [...rows.values()].slice(-200).reverse(),
    unmatchedLoads,
    ...(coverage ? { coverage } : {}),
  };
}
