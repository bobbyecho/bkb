import { z } from 'zod';
import { eventScopeSchema, networkBodyLimitSchema } from '@bkb/protocol';
const id = z.string().min(1).max(256);
export const workspaceContextSchema = z.strictObject({
  workspaceId: id,
  deviceId: id,
  targetId: id,
  metroEndpoint: z.string().min(1).max(2048),
});
export const consolePreferencesSchema = z.strictObject({
  query: z.string().max(512),
  level: z
    .string()
    .refine((value) => ['all', 'debug', 'log', 'info', 'warn', 'error'].includes(value)),
  sourceKind: z
    .string()
    .refine((value) => ['all', 'sdk', 'runtime', 'metro', 'native'].includes(value)),
  channel: z.string().max(128),
});
export const DEVICE_PANEL_WIDTH = { min: 320, max: 720, initial: 420 } as const;
// The device panel is a view preference: whether the feature is on, whether it is open
// and how wide it is. It never records connection state.
export const devicePanelSchema = z.strictObject({
  enabled: z.boolean(),
  open: z.boolean(),
  width: z.number().int().min(DEVICE_PANEL_WIDTH.min).max(DEVICE_PANEL_WIDTH.max),
});
export const defaultDevicePanel = {
  enabled: true,
  open: false,
  width: DEVICE_PANEL_WIDTH.initial,
};
export const presentationSchema = z.strictObject({
  version: z.literal(1),
  workspaceId: z.string().max(256),
  contexts: z.array(workspaceContextSchema).max(32),
  logs: z
    .array(z.strictObject({ scope: eventScopeSchema, filters: consolePreferencesSchema }))
    .max(32),
  devicePanel: devicePanelSchema.default(defaultDevicePanel),
  // Shows the live mirror's frame rate and input delay over the picture.
  mirrorStats: z.boolean().default(false),
  // Memory for full network bodies in the agent, in MB (absent: 100).
  networkBodyLimitMb: networkBodyLimitSchema.optional(),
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
  return {
    version: 1,
    workspaceId: '',
    contexts: [],
    logs: [],
    devicePanel: defaultDevicePanel,
    mirrorStats: false,
  };
}
