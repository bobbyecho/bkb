// The plugins that report events to the desktop, and the reserved channel each one uses. The
// reserved `bkb.` channels carry structured events that Console never shows. This file has no
// dependencies so the SDK can import it.
export const PLUGIN_CAPABILITIES = ['stateStores', 'queryCache'] as const;
export type PluginCapability = (typeof PLUGIN_CAPABILITIES)[number];

export const PLUGIN_CHANNELS: Record<PluginCapability, string> = {
  stateStores: 'bkb.state-stores',
  queryCache: 'bkb.query-cache',
};
export const STATE_STORES_CHANNEL = PLUGIN_CHANNELS.stateStores;
export const QUERY_CACHE_CHANNEL = PLUGIN_CHANNELS.queryCache;

export function isPluginChannel(channel: string): boolean {
  return PLUGIN_CAPABILITIES.some((capability) => PLUGIN_CHANNELS[capability] === channel);
}
