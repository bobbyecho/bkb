import { z } from 'zod';
import type { LogEvent, Target } from './models';
import type { NetworkEvent } from './network-provider';
export const NETWORK_CHANNEL = 'bkb.network';
const body = z.object({
  state: z.enum(['captured', 'omitted']),
  reason: z.string().max(256),
  value: z.json().optional(),
  size: z.number().int().nonnegative().optional(),
  truncated: z.boolean().optional(),
  bodyId: z.string().min(1).max(64).optional(),
});
const data = z.object({ headers: z.record(z.string().max(128), z.string().max(256)), body });
const base = z.object({
  version: z.literal(1),
  requestId: z.string().min(1).max(256),
  transport: z.enum(['fetch', 'xhr', 'android-okhttp']),
  timestamp: z.number().finite(),
  method: z.string().max(32),
  url: z.string().max(2048),
  request: data.optional(),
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
export interface NetworkRow {
  id: string;
  start?: Extract<NetworkEvent, { phase: 'start' }>;
  end?: Extract<NetworkEvent, { phase: 'end' }>;
  latest: NetworkEvent;
  status: string;
}
export function networkRows(
  events: LogEvent[],
  target: Target,
): { rows: NetworkRow[]; coverage?: NetworkCoverage } {
  const rows = new Map<string, NetworkRow>();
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
  return { rows: [...rows.values()].slice(-200).reverse(), ...(coverage ? { coverage } : {}) };
}
