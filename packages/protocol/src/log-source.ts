import { z } from 'zod';
const id = z.string().min(1).max(256);
export const logSourceRequestSchema = z.strictObject({
  workspaceId: id,
  targetId: id,
  runtimeInstanceId: id,
  eventId: id,
});
export const logSourceResultSchema = z.strictObject({
  frames: z
    .array(
      z.strictObject({
        id,
        file: z.string().max(4096),
        line: z.number().int().positive(),
        column: z.number().int().positive(),
        basis: z.enum(['local', 'live-metro']),
      }),
    )
    .max(10),
  unavailable: z.array(z.string().max(512)).max(10),
});
export type LogSourceRequest = z.infer<typeof logSourceRequestSchema>;
export type LogSourceResult = z.infer<typeof logSourceResultSchema>;
