import { z } from 'zod';
export const EVENT_RETENTION = {
  maxEvents: 5000,
  maxBytes: 8 * 1024 * 1024,
  workspaceEvents: 1000,
  workspaceBytes: 2 * 1024 * 1024,
  eventBytes: 65536,
  lifetimeMs: 30 * 60 * 1000,
} as const;
export const eventRetentionSchema = z.strictObject({
  workspaceId: z.string().min(1).max(256),
  retainedEvents: z.number().int().nonnegative(),
  retainedBytes: z.number().int().nonnegative(),
  evictedEvents: z.number().int().nonnegative(),
  expiredEvents: z.number().int().nonnegative(),
  oversizedEvents: z.number().int().nonnegative(),
});
export type EventRetention = z.infer<typeof eventRetentionSchema>;
