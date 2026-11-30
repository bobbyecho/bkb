import { inspectorActionSchema, inspectorDataSchema } from './inspector';
import { rendersActionSchema, renderSessionSchema } from './renders';
export * from './renders';
export * from './plugin-channels';
export * from './plugin-control';
export * from './state-store-rows';
export * from './query-cache-view';
export * from './plugin-source';
export * from './plugin-source-selection';
export * from './render-rows';
export type * from './renders-provider';
export * from './inspector';
export * from './inspector-support';
export type * from './inspector-provider';
export * from './preview';
export * from './log-source';
export { eventIdentity } from './event-identity';
import { eventRetentionSchema } from './event-retention';
export * from './event-retention';
import { lanPairingActionSchema, lanPairingSessionSchema, lanInterfaceSchema } from './pairing';
export * from './pairing';
export * from './bkb-config';
import { preflightStepsSchema, projectSettingsSchema } from './project-settings';
export * from './project-settings';
export * from './package-manager';
import { identityRegistrySchema, runtimeMetadataSchema } from './identity';
export * from './identity';
import { refreshRequestSchema } from './refresh';
export * from './refresh';
import {
  targetCapabilitiesSchema,
  nativeBindingSchema,
  nativeActionSchema,
  nativeSessionSchema,
  eventScopeSchema,
  metroOutputSchema,
} from './native';
export * from './native';
import { imageProviderSchema, imageSessionSchema, imageActionSchema } from './images-workbench';
import {
  assetRegistryHelloSchema,
  explorerActionSchema,
  explorerResultSchema,
} from './asset-explorer';
import { z } from 'zod';
import {
  storageProviderSchema,
  storageActionSchema,
  storageResultSchema,
} from './storage-workbench';
import { MAX_BATCH_EVENTS, PROTOCOL_VERSION } from './wire';
import { PLUGIN_CAPABILITIES } from './plugin-channels';
import { pluginActionSchema, pluginResultSchema } from './plugin-control';
import {
  networkBodyLimitSchema,
  networkBodyReplySchema,
  networkBodyRequestSchema,
} from './network-bodies';

export * from './wire';
export * from './navigation';
export type * from './models';
export { parseJsonFrame } from './json';

const identifier = z.string().min(1).max(256);
export const capturePausedSchema = z.object({
  workspaceId: identifier,
  layer: z.enum(['console', 'network']),
});
export type CaptureLayer = z.infer<typeof capturePausedSchema>['layer'];
const payload = z.json();

export const sdkEventSchema = z.object({
  eventId: identifier,
  sequence: z.number().int().nonnegative(),
  timestamp: z.number().finite(),
  channel: z.string().min(1).max(128),
  name: z.string().min(1).max(512),
  kind: z.enum(['log', 'table', 'span-start', 'span-end']),
  level: z.enum(['debug', 'log', 'info', 'warn', 'error']),
  payload,
  tags: z.record(z.string().max(128), z.string().max(512)),
  correlationId: identifier.optional(),
  spanId: identifier.optional(),
  durationMs: z.number().finite().nonnegative().optional(),
});

export const bundleOriginSchema = z
  .string()
  .max(256)
  .regex(/^https?:\/\/[^\s/?#]+$/);

export const sdkHelloSchema = z.object({
  renders: identifier.optional(),
  // The plugins that report events, each with the id of its provider in the app.
  plugins: z.partialRecord(z.enum(PLUGIN_CAPABILITIES), identifier).optional(),
  sessionProtocol: z.literal(1).optional(),
  capabilityVersion: z.literal(1).optional(),
  runtimeMetadata: runtimeMetadataSchema.optional(),
  runtimeReload: z.literal('sdk-reload-v1').optional(),
  // Where this runtime loaded its JavaScript bundle from, as scheme://host:port (development
  // builds only): lets BKB tell which Metro serves which device.
  bundleOrigin: bundleOriginSchema.optional(),
  inspector: z.string().min(1).max(256).optional(),
  nativeBinding: z.literal('rn-native-log-v1').optional(),
  type: z.literal('hello'),
  protocolVersion: z.literal(PROTOCOL_VERSION),
  projectId: identifier,
  token: z.string().min(16).max(256),
  runtimeInstanceId: identifier,
  app: z.object({ id: identifier, name: identifier, version: identifier.optional() }),
  imageProviders: z
    .array(imageProviderSchema)
    .max(2)
    .refine(
      (providers) =>
        new Set(providers.map((provider) => provider.providerId)).size === providers.length &&
        new Set(providers.map((provider) => provider.providerInstanceId)).size === providers.length,
    )
    .optional(),
  assetRegistry: assetRegistryHelloSchema.optional(),
  storageProviders: z
    .array(storageProviderSchema)
    .min(1)
    .max(4)
    .refine(
      (providers) =>
        new Set(providers.map((provider) => JSON.stringify([provider.id, provider.namespace])))
          .size === providers.length &&
        new Set(providers.map((provider) => provider.instanceId)).size === providers.length,
    )
    .optional(),
});

const dropCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
// Events the app threw away before they could be sent, counted since it started: all of them, and
// the ones that belonged to each plugin's channel.
export const clientDropsSchema = z.object({
  total: dropCount,
  plugins: z.partialRecord(z.enum(PLUGIN_CAPABILITIES), dropCount).optional(),
});
export const runtimeDropsSchema = clientDropsSchema.extend({
  workspaceId: identifier,
  targetId: identifier,
  runtimeInstanceId: identifier,
});

export const sdkBatchSchema = z.object({
  type: z.literal('events'),
  events: z.array(sdkEventSchema).min(1).max(MAX_BATCH_EVENTS),
  dropped: clientDropsSchema.optional(),
});

export const pairingFileStateSchema = z.object({
  workspaceId: identifier,
  status: z.enum(['current', 'needs-app-id', 'outdated', 'missing', 'foreign', 'invalid']),
  problem: z.string().max(512).optional(),
  name: z.string().max(256).optional(),
  android: z.object({ id: z.string().max(256), variant: z.string().max(64) }).optional(),
  ios: z
    .object({
      id: z.string().max(256),
      scheme: z.string().max(128).optional(),
      configuration: z.string().max(64),
    })
    .optional(),
  migrated: z.boolean().optional(),
  metroPort: z.number().int().min(1024).max(65535).optional(),
  metroPortSource: z.enum(['bkb', 'file']).optional(),
  // The rest of what the file holds, for Setup to show and edit.
  env: z.record(z.string(), z.string()).optional(),
  preflight: z.array(z.string()).optional(),
  approval: z.enum(['approved', 'pending', 'rejected']).optional(),
  diff: z.object({ before: z.string().max(70000), after: z.string().max(70000) }).optional(),
  connectionEndpoint: z.string().max(2048).optional(),
});

export const metroProcessStateSchema = z.object({
  workspaceId: identifier,
  port: z.number().int().min(1024).max(65535),
  status: z.enum(['starting', 'running', 'external', 'stopped', 'error']),
  node: z.string().max(64).optional(),
  message: z.string().max(512).optional(),
  pid: z.number().int().positive().optional(),
  command: z.string().max(1024).optional(),
});

// One Metro server on this machine, merged by loopback port from the Metros BKB started, the
// endpoints projects saved, the ports bkb.config.json files reserve and what a port scan found.
export const metroServerSchema = z.object({
  port: z.number().int().min(1).max(65535),
  endpoint: z.string().max(256),
  workspaceId: identifier.optional(),
  projectRoot: z.string().max(4096).optional(),
  origin: z.enum(['bkb', 'external', 'unregistered']),
  status: z.enum(['starting', 'running', 'not-running', 'error', 'occupied']),
  pid: z.number().int().positive().optional(),
  command: z.string().max(1024).optional(),
  node: z.string().max(64).optional(),
  message: z.string().max(512).optional(),
  // The project whose bkb.config.json reserves this port as metro.port.
  reservedBy: identifier.optional(),
  saved: z.boolean().optional(),
  // A process that is not a Metro holds the port.
  occupant: z.object({ name: z.string().max(256), pid: z.number().int().positive() }).optional(),
  // A Metro that BKB may stop: BKB started it, or its PID listens on the port and the port
  // answers /status as a running packager.
  canStop: z.boolean().optional(),
  // SIGTERM was sent and the port still answered after five seconds.
  stopStalled: z.boolean().optional(),
  // The devices whose app loaded its bundle from this Metro, as "Pixel 9 Pro · Android 16".
  devices: z.array(z.string().max(256)).max(32).optional(),
});

export const appBuildStateSchema = z.object({
  workspaceId: identifier,
  deviceId: z.string().min(1).max(256),
  status: z.enum(['building', 'installed', 'failed']),
  message: z.string().max(512).optional(),
});

export const agentCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('build-app'),
    projectId: identifier,
    deviceId: z.string().min(1).max(256),
    // Rebuild app: clear the Metro cache and prepare the native folders before the build.
    rebuild: z.boolean(),
  }),
  z.object({
    type: z.literal('launch-app'),
    projectId: identifier,
    deviceId: z.string().min(1).max(256),
  }),
  z.object({
    type: z.literal('reset-metro'),
    projectId: identifier,
    deviceId: z.string().min(1).max(256),
  }),
  z.object({
    type: z.literal('metro-process'),
    projectId: identifier,
    action: z.enum(['start', 'stop', 'restart']),
  }),
  z.object({ type: z.literal('scan-metro') }),
  z.object({
    type: z.literal('stop-metro'),
    port: z.number().int().min(1).max(65535),
    force: z.boolean(),
    // The program holding the port when it is not a Metro; only that PID is signalled.
    pid: z.number().int().positive().optional(),
  }),
  z.object({ type: z.literal('move-metro-port'), projectId: identifier }),
  z.object({ type: z.literal('release-metro-port'), projectId: identifier }),
  z.object({
    type: z.literal('pairing-file'),
    projectId: identifier,
    action: z.enum(['write', 'read']),
  }),
  z.object({
    type: z.literal('project-settings'),
    projectId: identifier,
    settings: projectSettingsSchema,
  }),
  z.object({
    type: z.literal('approve-preflight'),
    projectId: identifier,
    // The commands the owner was shown.
    steps: preflightStepsSchema,
  }),
  z.object({
    type: z.literal('reject-preflight'),
    projectId: identifier,
    steps: preflightStepsSchema,
  }),
  z.object({ type: z.literal('run-preflight'), projectId: identifier }),
  z.object({ type: z.literal('config-text'), projectId: identifier }),
  z.object({
    type: z.literal('write-config'),
    projectId: identifier,
    // The file as the owner typed it; the agent checks it against the schema before writing.
    text: z.string().max(262144),
  }),
  z.object({ type: z.literal('renders'), action: rendersActionSchema }),
  z.object({ type: z.literal('snapshot'), withoutEvents: z.boolean().optional() }),
  z.object({ type: z.literal('lan-pairing'), action: lanPairingActionSchema }),
  z.object({ type: z.literal('inspector'), action: inspectorActionSchema }),
  z.object({ type: z.literal('refresh'), request: refreshRequestSchema }),
  z.object({ type: z.literal('add-project'), root: z.string().min(1).max(4096) }),
  z.object({ type: z.literal('remove-project'), projectId: identifier }),
  z.object({ type: z.literal('refresh-devices') }),
  z.object({ type: z.literal('add-metro'), projectId: identifier, endpoint: z.url().max(2048) }),
  z.object({ type: z.literal('remove-metro'), projectId: identifier, endpoint: z.url().max(2048) }),
  z.object({ type: z.literal('images'), ...imageActionSchema.shape }),
  z.object({ type: z.literal('asset-explorer'), action: explorerActionSchema }),
  z.object({ type: z.literal('storage'), action: storageActionSchema }),
  z.object({ type: z.literal('plugin'), action: pluginActionSchema }),
  z.object({ type: z.literal('network-body'), request: networkBodyRequestSchema }),
  z.object({ type: z.literal('network-body-limit'), megabytes: networkBodyLimitSchema }),
  z.object({ type: z.literal('native-action'), ...nativeActionSchema.shape }),
  z.object({ type: z.literal('clear-events'), ...eventScopeSchema.shape }),
  z.object({ type: z.literal('capture-pause'), ...capturePausedSchema.shape, paused: z.boolean() }),
  z.object({
    type: z.literal('attach-metro-output'),
    workspaceId: identifier,
    endpoint: z.string().max(2048),
    file: z.string().max(4096),
  }),
  z.object({
    type: z.literal('detach-metro-output'),
    workspaceId: identifier,
    endpoint: z.string().max(2048),
  }),
  z.object({ type: z.literal('shutdown') }),
]);

export const agentRequestSchema = z.object({ id: identifier, command: agentCommandSchema });
export const agentReplySchema = z.discriminatedUnion('ok', [
  z.object({
    id: identifier,
    ok: z.literal(true),
    // Absent from a network body reply. Zod 4 makes a bare unknown() key required.
    snapshot: z.unknown().optional(),
    assetExplorer: explorerResultSchema.optional(),
    storage: storageResultSchema.optional(),
    plugin: pluginResultSchema.optional(),
    inspector: inspectorDataSchema.optional(),
    networkBody: networkBodyReplySchema.optional(),
    configText: z.string().optional(),
  }),
  z.object({ id: identifier, ok: z.literal(false), error: z.string().max(2048) }),
]);

export type AgentCommand = z.infer<typeof agentCommandSchema>;
export type AgentRequest = z.infer<typeof agentRequestSchema>;

export const projectSchema = z.object({
  id: identifier,
  workspaceId: identifier,
  name: identifier,
  root: z.string(),
  framework: z.enum(['react-native', 'expo']),
  reactNativeVersion: z.string(),
  expoVersion: z.string().optional(),
  token: z.string(),
  metroEndpoints: z.array(z.string()),
  preflightApproval: z.string().max(128).optional(),
  configApproval: z
    .object({
      hash: z.string().max(128),
      head: z.string().max(64).optional(),
      config: z.string().max(70000),
      rejected: z.string().max(128).optional(),
    })
    .optional(),
  metroPort: z.number().int().min(1024).max(65535).optional(),
  listenerEndpoint: z.string().max(2048).optional(),
});
export const deviceSchema = z.object({
  id: identifier,
  name: identifier,
  platform: z.enum(['android', 'ios']),
  kind: z.enum(['emulator', 'simulator', 'physical']),
  status: z.enum(['connected', 'disconnected', 'unauthorized']),
  osVersion: z.string().optional(),
});
export const targetSchema = z.object({
  inspectorInstanceId: identifier.optional(),
  connectionGeneration: identifier.optional(),
  id: identifier,
  projectId: identifier,
  workspaceId: identifier,
  runtimeInstanceId: identifier,
  appId: z.string(),
  name: z.string(),
  kind: z.enum(['runtime', 'bundler']).optional(),
  capabilityVersion: z.literal(1).optional(),
  runtimeMetadata: runtimeMetadataSchema.optional(),
  capabilities: targetCapabilitiesSchema.optional(),
  binding: nativeBindingSchema.optional(),
  source: z.enum(['sdk', 'metro']),
  status: z.enum(['connected', 'disconnected']),
  deviceId: z.string().optional(),
  metroEndpoint: z.string().optional(),
  bundleOrigin: bundleOriginSchema.optional(),
});
export const logEventSchema = sdkEventSchema.extend({
  deviceId: identifier.optional(),
  metroEndpoint: z.string().max(2048).optional(),
  processId: z.number().int().positive().optional(),
  projectId: identifier,
  workspaceId: identifier,
  targetId: identifier,
  runtimeInstanceId: identifier,
  source: z.enum(['sdk', 'runtime', 'native', 'metro']),
});
export const snapshotSchema = z.object({
  capturePaused: z.array(capturePausedSchema).max(128).optional(),
  clientDrops: z.array(runtimeDropsSchema).max(128).optional(),
  renders: z.array(renderSessionSchema).optional(),
  lanPairings: z.array(lanPairingSessionSchema).optional(),
  lanInterfaces: z.array(lanInterfaceSchema).optional(),
  registry: identityRegistrySchema.optional(),
  protocolVersion: z.literal(PROTOCOL_VERSION),
  status: z.literal('ready'),
  endpoint: z.string(),
  projects: z.array(projectSchema),
  devices: z.array(deviceSchema),
  targets: z.array(targetSchema),
  events: z.array(logEventSchema),
  eventRetention: z.array(eventRetentionSchema).optional(),
  notices: z.array(z.string()),
  droppedEvents: z.number(),
  nativeLogs: z.array(nativeSessionSchema).max(8).optional(),
  metroOutputs: z.array(metroOutputSchema).max(8).optional(),
  images: z.array(imageSessionSchema).max(16).default([]),
  pairingFiles: z.array(pairingFileStateSchema).max(64).optional(),
  metroProcesses: z.array(metroProcessStateSchema).max(64).optional(),
  metroServers: z.array(metroServerSchema).max(128).optional(),
  appBuilds: z.array(appBuildStateSchema).max(64).optional(),
  tools: z
    .object({ adb: z.string().max(4096).optional(), xcrun: z.string().max(4096).optional() })
    .optional(),
});

export { matchesEventScope } from './event-scope';
export { captureLayer } from './capture-layer';
export { CONSOLE_CAPTURE_CHANNEL, isForwardedClientLog } from './metro-client-log';
export type * from './network-provider';
export * from './network';
export * from './network-bodies';
export * from './log-values';
