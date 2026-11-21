import { z } from 'zod';
const identifier = z.string().min(1).max(256);
export const renderHighlightSettingsSchema = z.strictObject({
  mode: z.enum(['off', 'outline', 'flash']),
  holdMs: z.number().finite().min(350).max(2000),
  intensity: z.number().finite().min(0.25).max(1),
});
export const rendersActionSchema = z.strictObject({
  workspaceId: z.string().min(1).max(256),
  targetId: z.string().min(1).max(256),
  runtimeInstanceId: z.string().min(1).max(256),
  operation: z.enum(['start', 'stop', 'reset', 'highlight']),
  baselineId: z.string().min(1).max(256).optional(),
  highlight: renderHighlightSettingsSchema.optional(),
});
export type RendersAction = z.infer<typeof rendersActionSchema>;
export const renderSourceSelectionSchema = z.strictObject({
  workspaceId: identifier,
  targetId: identifier,
  runtimeInstanceId: identifier,
  baselineId: identifier,
  instanceId: identifier,
  eventId: identifier,
});
export type RenderSourceSelection = z.infer<typeof renderSourceSelectionSchema>;
export const renderTrackingStateSchema = z.strictObject({
  status: z.enum(['idle', 'tracking', 'unavailable', 'disabled']),
  reason: z.string().min(1).max(1024),
  backends: z.array(z.string().min(1).max(256)).max(16),
  overlay: renderHighlightSettingsSchema
    .extend({
      effectiveMode: z.enum(['off', 'outline', 'flash']),
      reducedMotion: z.boolean(),
      hostReady: z.boolean(),
    })
    .optional(),
});
export const renderSessionSchema = z.strictObject({
  workspaceId: identifier,
  targetId: identifier,
  runtimeInstanceId: identifier,
  instanceId: identifier,
  baselineId: identifier.nullable(),
  state: renderTrackingStateSchema,
});
export type RenderSession = z.infer<typeof renderSessionSchema>;
export const rendersResultSchema = z.strictObject({
  type: z.literal('renders-result'),
  requestId: z.string().min(1).max(256),
  instanceId: z.string().min(1).max(256),
  runtimeInstanceId: z.string().min(1).max(256),
  state: renderTrackingStateSchema,
});
