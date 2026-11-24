import { NETWORK_CHANNEL } from './network';
import { RENDERS_CHANNEL } from './render-rows';
import { pluginOfChannel } from './plugin-channels';
import type { CaptureLayer } from './capture-layers';
import type { LogEvent } from './models';

// The Pause button of a list tool covers one layer of events: Console, Network, or one plugin.
// Native logs stop through their own session and Re-renders has its own controls, so neither
// belongs to a layer here.
export function captureLayer(
  event: Pick<LogEvent, 'source' | 'channel'>,
): CaptureLayer | undefined {
  if (event.source === 'native' || event.channel === RENDERS_CHANNEL) return undefined;
  const plugin = pluginOfChannel(event.channel);
  if (plugin) return plugin;
  return event.channel === NETWORK_CHANNEL ? 'network' : 'console';
}
