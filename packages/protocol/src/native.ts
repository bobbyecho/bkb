import { z } from 'zod';
const id = z.string().min(1).max(256);
export const capabilityCauseSchema = z.enum([
  'ready',
  'partial',
  'not-negotiated',
  'not-registered',
  'not-implemented',
  'unbound',
  'disconnected',
  'error',
]);
export const capabilitySchema = z.strictObject({
  cause: capabilityCauseSchema.optional(),
  status: z.enum(['available', 'limited', 'unavailable']),
  reason: z.string().max(512),
});
export const targetCapabilitiesSchema = z.object({
  reRenders: capabilitySchema.optional(),
  stateStores: capabilitySchema.optional(),
  queryCache: capabilitySchema.optional(),
  sqlite: capabilitySchema.optional(),
  refresh: capabilitySchema.optional(),
  console: capabilitySchema.optional(),
  storage: capabilitySchema.optional(),
  assetRegistration: capabilitySchema.optional(),
  nativeBinding: capabilitySchema.optional(),
  nativeLogs: capabilitySchema.optional(),
  inspector: capabilitySchema.optional(),
  network: capabilitySchema.optional(),
});
export const nativeBindingSchema = z.strictObject({
  id,
  deviceId: id,
  platform: z.enum(['android', 'ios']),
  appId: id,
  pid: z.number().int().positive(),
  identity: z.string().min(1).max(4096),
  verifiedAt: z.number().finite(),
});
export const nativeSessionSchema = z.strictObject({
  workspaceId: id,
  targetId: id,
  runtimeInstanceId: id,
  deviceId: id,
  status: z.enum(['verifying', 'idle', 'active', 'unavailable']),
  reason: z.string().max(512),
  binding: nativeBindingSchema.optional(),
  droppedLines: z.number().int().nonnegative(),
});
export const nativeActionSchema = z.strictObject({
  operation: z.enum(['verify', 'start', 'stop', 'unbind']),
  workspaceId: id,
  targetId: id,
  deviceId: id,
});
export const eventScopeSchema = z.strictObject({
  channel: z.string().min(1).max(128).optional(),
  workspaceId: id,
  targetId: id,
  deviceId: id,
  metroEndpoint: z.string().max(2048),
  layer: z.enum(['console', 'native']),
});
export type NativeBinding = z.infer<typeof nativeBindingSchema>;
export type NativeSession = z.infer<typeof nativeSessionSchema>;
export type NativeAction = z.infer<typeof nativeActionSchema>;
export type EventScope = z.infer<typeof eventScopeSchema>;
export const metroOutputSchema = z.strictObject({
  workspaceId: id,
  endpoint: z.string().max(2048),
  status: z.enum(['active', 'unavailable']),
  reason: z.string().max(512),
});
export type MetroOutput = z.infer<typeof metroOutputSchema>;

export type TargetCapabilities = z.infer<typeof targetCapabilitiesSchema>;
