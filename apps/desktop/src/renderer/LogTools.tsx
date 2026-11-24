import { NETWORK_CHANNEL, RENDERS_CHANNEL, isPluginChannel } from '@bkb/protocol';
import type { AgentSnapshot } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { Console } from './Console';
import type { LogRequest } from './Console';
import { useNativeLogs } from './use-native-logs';
import { useCapturePause } from './use-capture-pause';
export function LogTools({
  view,
  snapshot,
  selection,
  run,
  report,
  logRequest,
}: {
  view: 'console' | 'native-logs';
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  report: (message: string) => void;
  logRequest?: LogRequest | undefined;
}): React.JSX.Element {
  const layer = view === 'native-logs' ? 'native' : 'console';
  const scope = {
    workspaceId: selection.project?.workspaceId ?? '',
    targetId: selection.targetId,
    deviceId: selection.deviceId,
    metroEndpoint: selection.metroEndpoint,
    layer,
  } as const;
  const consolePause = useCapturePause(snapshot, scope.workspaceId, 'console', run);
  const native = useNativeLogs({
    enabled: layer === 'native',
    snapshot,
    workspaceId: scope.workspaceId,
    targetId: scope.targetId,
    deviceId: scope.deviceId,
    run,
  });
  return (
    <Console
      key={JSON.stringify(scope)}
      scope={JSON.stringify(scope)}
      events={selection.events.filter(
        (event) =>
          event.channel !== NETWORK_CHANNEL &&
          event.channel !== RENDERS_CHANNEL &&
          !isPluginChannel(event.channel),
      )}
      project={selection.project}
      report={report}
      layer={layer}
      devices={snapshot.devices}
      logRequest={logRequest}
      emptyNote={
        layer === 'native'
          ? native.note
          : consolePause.paused
            ? 'Capture is paused. Press the play button to see new logs.'
            : undefined
      }
      pause={layer === 'native' ? native.pause : consolePause}
    />
  );
}
