import type { LogEvent } from './models';
import type { EventScope } from './native';
import { NETWORK_CHANNEL } from './network';
import { RENDERS_CHANNEL } from './render-rows';
import { isPluginChannel } from './plugin-channels';
export function matchesEventScope(event: LogEvent, scope: EventScope): boolean {
  if (
    (scope.channel !== undefined && event.channel !== scope.channel) ||
    (scope.channel === undefined &&
      scope.layer === 'console' &&
      (event.channel === NETWORK_CHANNEL ||
        event.channel === RENDERS_CHANNEL ||
        isPluginChannel(event.channel))) ||
    event.workspaceId !== scope.workspaceId ||
    (scope.layer === 'native') !== (event.source === 'native')
  )
    return false;
  if (scope.targetId !== 'all' && event.targetId !== scope.targetId) return false;
  if (
    scope.layer !== 'native' &&
    scope.metroEndpoint !== 'all' &&
    (scope.metroEndpoint === 'unbound'
      ? !!event.metroEndpoint
      : event.metroEndpoint !== scope.metroEndpoint)
  )
    return false;
  if (event.source === 'metro' && scope.targetId === 'all') return true;
  return (
    scope.deviceId === 'all' ||
    (scope.deviceId === 'unbound' ? !event.deviceId : event.deviceId === scope.deviceId)
  );
}
