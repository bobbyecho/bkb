import { z } from 'zod';
export const EVENT_RETENTION = {
  maxEvents: 10000,
  maxBytes: 16 * 1024 * 1024,
  workspaceEvents: 5000,
  workspaceBytes: 8 * 1024 * 1024,
  eventBytes: 65536,
  // Only the replay-suppression marker of an idle SDK stream expires; events never do.
  idleStreamMs: 30 * 60 * 1000,
} as const;
export const eventRetentionSchema = z.strictObject({
  workspaceId: z.string().min(1).max(256),
  retainedEvents: z.number().int().nonnegative(),
  retainedBytes: z.number().int().nonnegative(),
  evictedEvents: z.number().int().nonnegative(),
  oversizedEvents: z.number().int().nonnegative(),
});
export type EventRetention = z.infer<typeof eventRetentionSchema>;
