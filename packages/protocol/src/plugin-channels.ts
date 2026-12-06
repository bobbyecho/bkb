// The plugins that report events to the desktop, and the reserved channel each one uses. The
// reserved `bkb.` channels carry structured events that Console never shows. This file has no
// dependencies so the SDK can import it.
export const PLUGIN_CAPABILITIES = ['stateStores', 'queryCache', 'sqlite'] as const;
export type PluginCapability = (typeof PLUGIN_CAPABILITIES)[number];

export const PLUGIN_CHANNELS: Record<PluginCapability, string> = {
  stateStores: 'bkb.state-stores',
  queryCache: 'bkb.query-cache',
  sqlite: 'bkb.sqlite',
};
export const STATE_STORES_CHANNEL = PLUGIN_CHANNELS.stateStores;
export const QUERY_CACHE_CHANNEL = PLUGIN_CHANNELS.queryCache;
export const SQLITE_CHANNEL = PLUGIN_CHANNELS.sqlite;

export function pluginOfChannel(channel: string): PluginCapability | undefined {
  return PLUGIN_CAPABILITIES.find((capability) => PLUGIN_CHANNELS[capability] === channel);
}

export function isPluginChannel(channel: string): boolean {
  return pluginOfChannel(channel) !== undefined;
}

// The two messages of a request to a plugin in the app. The agent sends the command to one
// runtime and the SDK answers with the result; both carry the id the agent made for the request.
export interface PluginCommandMessage {
  type: 'plugin-command';
  requestId: string;
  capability: PluginCapability;
  runtimeInstanceId: string;
  command: unknown;
}

export interface PluginResultMessage {
  type: 'plugin-result';
  requestId: string;
  capability: PluginCapability;
  runtimeInstanceId: string;
  result: unknown;
}

// A reply must fit one SDK frame, which the transport limits to 16000 characters.
export const MAX_PLUGIN_RESULT_CHARACTERS = 14000;
