import type { z } from 'zod';
import { PLUGIN_CAPABILITIES, PLUGIN_CHANNELS } from '../plugin-channels';
import type { PluginCapability } from '../plugin-channels';
import { cacheEventSchema } from './query-cache';
import { storeUpdateSchema } from './state-stores';

const payloadSchemas: Record<PluginCapability, z.ZodType> = {
  stateStores: storeUpdateSchema,
  queryCache: cacheEventSchema,
};

// The schema the payloads of a plugin channel must satisfy before the agent keeps them, or
// undefined for a channel that is not a plugin's.
export function pluginPayloadSchema(channel: string): z.ZodType | undefined {
  const capability = PLUGIN_CAPABILITIES.find((name) => PLUGIN_CHANNELS[name] === channel);
  return capability ? payloadSchemas[capability] : undefined;
}
