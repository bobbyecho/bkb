import { NETWORK_CHANNEL } from './network';
import { RENDERS_CHANNEL } from './render-rows';
import { isPluginChannel } from './plugin-channels';
import type { LogEvent } from './models';

// The Pause button of a list tool covers one layer of events. Native logs stop through their
// own session, and Re-renders and the plugins have their own controls, so none belongs to a
// layer here.
export function captureLayer(
  event: Pick<LogEvent, 'source' | 'channel'>,
): 'console' | 'network' | undefined {
  if (
    event.source === 'native' ||
    event.channel === RENDERS_CHANNEL ||
    isPluginChannel(event.channel)
  )
    return undefined;
  return event.channel === NETWORK_CHANNEL ? 'network' : 'console';
}
