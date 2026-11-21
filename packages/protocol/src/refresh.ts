import { z } from 'zod';
import { refreshKeyboardShortcutSchema } from './navigation';
const id = z.string().min(1).max(256);
export const refreshRequestSchema = z.discriminatedUnion('scope', [
  z.strictObject({
    scope: z.literal('runtime'),
    workspaceId: id,
    targetId: id,
    runtimeInstanceId: id,
  }),
  z.strictObject({ scope: z.literal('metro'), workspaceId: id, endpoint: z.string().max(2048) }),
]);
export const refreshShortcutSchema = refreshKeyboardShortcutSchema;
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;
