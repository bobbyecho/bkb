import { z } from 'zod';
import { eventScopeSchema } from '@bkb/protocol';
const id = z.string().min(1).max(256);
export const workspaceContextSchema = z.strictObject({
  workspaceId: id,
  deviceId: id,
  targetId: id,
  metroEndpoint: z.string().min(1).max(2048),
});
export const consolePreferencesSchema = z.strictObject({
  query: z.string().max(512),
  level: z.string().refine((value) => ['all', 'debug', 'info', 'warn', 'error'].includes(value)),
  sourceKind: z
    .string()
    .refine((value) => ['all', 'sdk', 'runtime', 'metro', 'native'].includes(value)),
  channel: z.string().max(128),
});
export const presentationSchema = z.strictObject({
  version: z.literal(1),
  workspaceId: z.string().max(256),
  contexts: z.array(workspaceContextSchema).max(32),
  logs: z
    .array(z.strictObject({ scope: eventScopeSchema, filters: consolePreferencesSchema }))
    .max(32),
});
export type PresentationPreferences = z.infer<typeof presentationSchema>;
export type ConsolePreferences = z.infer<typeof consolePreferencesSchema>;
export const defaultConsolePreferences: ConsolePreferences = {
  query: '',
  level: 'all',
  sourceKind: 'all',
  channel: 'all',
};
export function defaultPresentation(): PresentationPreferences {
  return { version: 1, workspaceId: '', contexts: [], logs: [] };
}
