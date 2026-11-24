import { z } from 'zod';
import { diagnosticIdSchema } from './diagnostics/common';
import { PLUGIN_CAPABILITIES } from './plugin-channels';

// What the desktop can ask a plugin in the app. Today only React Query takes requests: refetch
// or invalidate one query, and read its data.

const queryTarget = {
  clientId: diagnosticIdSchema,
  queryId: z.string().min(1).max(512),
};

export const queryCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('refetch'), ...queryTarget }),
  z.strictObject({ operation: z.literal('invalidate'), ...queryTarget }),
  z.strictObject({ operation: z.literal('read-data'), ...queryTarget }),
  // Sends the state of every query of the client again, after the desktop cleared its history.
  z.strictObject({ operation: z.literal('resync'), clientId: diagnosticIdSchema }),
]);

export const queryResultSchema = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('done'), fetchStarted: z.boolean() }),
  z.strictObject({ outcome: z.literal('refused'), reason: z.string().max(256) }),
  z.strictObject({
    outcome: z.literal('data'),
    data: z.json(),
    // True when the value was cut or contains parts the serializer left out.
    truncated: z.boolean(),
  }),
]);

const scope = {
  workspaceId: diagnosticIdSchema,
  targetId: diagnosticIdSchema,
  runtimeInstanceId: diagnosticIdSchema,
};

export const pluginActionSchema = z.discriminatedUnion('capability', [
  z.strictObject({ capability: z.literal('queryCache'), ...scope, command: queryCommandSchema }),
]);

export const pluginResultSchema = z.discriminatedUnion('capability', [
  z.strictObject({ capability: z.literal('queryCache'), result: queryResultSchema }),
]);

// What a plugin sends back over the wire, before its result is checked for the capability.
export const pluginWireResultSchema = z.strictObject({
  type: z.literal('plugin-result'),
  requestId: z.string().min(1).max(256),
  capability: z.enum(PLUGIN_CAPABILITIES),
  runtimeInstanceId: diagnosticIdSchema,
  result: z.json(),
});

export type PluginAction = z.infer<typeof pluginActionSchema>;
export type PluginResult = z.infer<typeof pluginResultSchema>;
export type QueryCommand = z.infer<typeof queryCommandSchema>;
export type QueryResult = z.infer<typeof queryResultSchema>;
