import { z } from 'zod';
import { capabilitySchema, nativeBindingSchema, capabilityCauseSchema } from './native';
export const projectIdSchema = z.string().min(1).max(256).brand<'ProjectId'>();
export const workspaceIdSchema = z.string().min(1).max(256).brand<'WorkspaceId'>();
export const metroIdSchema = z.string().min(1).max(256).brand<'MetroId'>();
export const deviceIdSchema = z.string().min(1).max(256).brand<'DeviceId'>();
export const runtimeIdSchema = z.string().min(1).max(256).brand<'RuntimeId'>();
export const applicationIdSchema = z.string().min(1).max(256).brand<'ApplicationId'>();
export const processGenerationIdSchema = z.string().min(1).max(256).brand<'ProcessGenerationId'>();
const id = z.string().min(1).max(256);
export const runtimeMetadataSchema = z.strictObject({
  platform: z.enum(['android', 'ios', 'unknown']).optional(),
  reactNativeVersion: id.optional(),
  reactVersion: id.optional(),
  engine: z.enum(['hermes', 'jsc', 'v8', 'unknown']).optional(),
  architecture: z.enum(['paper', 'fabric', 'unknown']).optional(),
  build: z.enum(['development', 'production', 'unknown']).optional(),
  workflow: z.enum(['bare', 'expo-development-build', 'expo-go', 'unknown']).optional(),
});
export const runtimeCapabilityNames = [
  'console',
  'refresh',
  'images',
  'storage',
  'assetRegistration',
  'nativeBinding',
  'nativeLogs',
  'inspector',
  'network',
  'reRenders',
  'stateStores',
  'queryCache',
] as const;
export const registryCapabilitySchema = capabilitySchema.extend({
  reason: z.string().min(1).max(512),
  cause: capabilityCauseSchema,
});
const nativeIdentitySchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('unbound') }),
  z.strictObject({
    status: z.literal('verified'),
    processGenerationId: processGenerationIdSchema,
    deviceId: deviceIdSchema,
    binding: nativeBindingSchema,
  }),
]);
export const runtimeIdentitySchema = z.strictObject({
  connectionGeneration: id.nullable(),
  runtimeId: runtimeIdSchema,
  targetId: id,
  runtimeInstanceId: id,
  projectId: projectIdSchema,
  workspaceId: workspaceIdSchema,
  applicationId: applicationIdSchema.nullable(),
  declaredAppId: z.string().max(256),
  source: z.enum(['sdk', 'metro']),
  kind: z.enum(['runtime', 'bundler']),
  status: z.enum(['connected', 'disconnected']),
  capabilityVersion: z.literal(1).nullable(),
  metadata: runtimeMetadataSchema.nullable(),
  metro: z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('unbound') }),
    z.strictObject({ status: z.literal('registered'), metroId: metroIdSchema }),
  ]),
  native: nativeIdentitySchema,
  capabilities: z.record(z.enum(runtimeCapabilityNames), registryCapabilitySchema),
});
export const workspaceIdentitySchema = z.strictObject({
  workspaceId: workspaceIdSchema,
  projectId: projectIdSchema,
  root: z.string().min(1).max(4096),
  capabilities: z.strictObject({
    assets: registryCapabilitySchema,
    bundleAnalysis: registryCapabilitySchema,
  }),
});
export const metroIdentitySchema = z.strictObject({
  metroId: metroIdSchema,
  workspaceId: workspaceIdSchema,
  endpoint: z.string().max(2048),
  evidence: z.literal('configured-endpoint'),
  serverInstanceId: z.null(),
});
export const deviceIdentitySchema = z.strictObject({
  deviceId: deviceIdSchema,
  platform: z.enum(['android', 'ios']),
  kind: z.enum(['emulator', 'simulator', 'physical']),
  status: z.enum(['connected', 'disconnected', 'unauthorized']),
});
export const identityRegistrySchema = z
  .strictObject({
    version: z.literal(1),
    workspaces: z.array(workspaceIdentitySchema),
    metros: z.array(metroIdentitySchema),
    devices: z.array(deviceIdentitySchema),
    runtimes: z.array(runtimeIdentitySchema),
  })
  .superRefine((registry, context) => {
    const invalid = (message: string): void => context.addIssue({ code: 'custom', message });
    const unique = (values: string[], name: string): void => {
      if (new Set(values).size !== values.length) invalid('Duplicate ' + name + ' identity.');
    };
    unique(
      registry.workspaces.map((item) => item.workspaceId),
      'workspace',
    );
    unique(
      registry.metros.map((item) => item.metroId),
      'Metro',
    );
    unique(
      registry.devices.map((item) => item.deviceId),
      'device',
    );
    unique(
      registry.runtimes.map((item) => item.runtimeId),
      'runtime',
    );
    const workspaces = new Map(registry.workspaces.map((item) => [item.workspaceId, item]));
    const metros = new Map(registry.metros.map((item) => [item.metroId, item]));
    const devices = new Map(registry.devices.map((item) => [item.deviceId, item]));
    for (const metro of registry.metros)
      if (!workspaces.has(metro.workspaceId)) invalid('Metro workspace is missing.');
    for (const runtime of registry.runtimes) {
      if (workspaces.get(runtime.workspaceId)?.projectId !== runtime.projectId)
        invalid('Runtime workspace/project mismatch.');
      if (
        runtime.metro.status === 'registered' &&
        metros.get(runtime.metro.metroId)?.workspaceId !== runtime.workspaceId
      )
        invalid('Runtime Metro belongs to another workspace.');
      if (runtime.native.status !== 'verified') continue;
      const native = runtime.native;
      const device = devices.get(native.deviceId);
      if (
        runtime.status !== 'connected' ||
        device?.status !== 'connected' ||
        device.platform !== native.binding.platform ||
        native.deviceId !== native.binding.deviceId ||
        native.binding.appId !== runtime.declaredAppId
      )
        invalid('Native identity does not match its connected runtime/device/application.');
    }
  });
export type IdentityRegistry = z.infer<typeof identityRegistrySchema>;
export type RuntimeIdentity = z.infer<typeof runtimeIdentitySchema>;
export type RegistryCapability = z.infer<typeof registryCapabilitySchema>;
export type RuntimeCapabilityName = (typeof runtimeCapabilityNames)[number];
export type WorkspaceId = z.infer<typeof workspaceIdSchema>;
export type ProjectId = z.infer<typeof projectIdSchema>;
export type MetroId = z.infer<typeof metroIdSchema>;
export type DeviceId = z.infer<typeof deviceIdSchema>;
export type RuntimeId = z.infer<typeof runtimeIdSchema>;
export type ApplicationId = z.infer<typeof applicationIdSchema>;
export type ProcessGenerationId = z.infer<typeof processGenerationIdSchema>;
