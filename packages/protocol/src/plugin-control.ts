import { z } from 'zod';
import { diagnosticIdSchema } from './diagnostics/common';
import { PLUGIN_CAPABILITIES } from './plugin-channels';
import { sqliteCommandSchema, sqliteResultSchema } from './diagnostics/sqlite';

// What the desktop can ask a plugin in the app. React Query takes requests (refetch or invalidate
// one query, read its data, resend its rows), Zustand one (read a store's state) and SQLite reads
// (schema, a page of rows, resend its snapshot).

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

const refusedResult = z.strictObject({
  outcome: z.literal('refused'),
  reason: z.string().max(256),
});
const dataResult = z.strictObject({
  outcome: z.literal('data'),
  data: z.json(),
  // True when the value was cut or contains parts the serializer left out.
  truncated: z.boolean(),
});

export const queryResultSchema = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('done'), fetchStarted: z.boolean() }),
  refusedResult,
  dataResult,
]);

// A Zustand store takes one request: read the state it holds now.
export const stateCommandSchema = z.strictObject({
  operation: z.literal('read-state'),
  storeId: diagnosticIdSchema,
});
export const stateResultSchema = z.discriminatedUnion('outcome', [refusedResult, dataResult]);

const scope = {
  workspaceId: diagnosticIdSchema,
  targetId: diagnosticIdSchema,
  runtimeInstanceId: diagnosticIdSchema,
};

export const pluginActionSchema = z.discriminatedUnion('capability', [
  z.strictObject({ capability: z.literal('queryCache'), ...scope, command: queryCommandSchema }),
  z.strictObject({ capability: z.literal('stateStores'), ...scope, command: stateCommandSchema }),
  z.strictObject({ capability: z.literal('sqlite'), ...scope, command: sqliteCommandSchema }),
]);

export const pluginResultSchema = z.discriminatedUnion('capability', [
  z.strictObject({ capability: z.literal('queryCache'), result: queryResultSchema }),
  z.strictObject({ capability: z.literal('stateStores'), result: stateResultSchema }),
  z.strictObject({ capability: z.literal('sqlite'), result: sqliteResultSchema }),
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
export type StateCommand = z.infer<typeof stateCommandSchema>;
export type StateResult = z.infer<typeof stateResultSchema>;
