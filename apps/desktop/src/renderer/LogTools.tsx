import { EventRetention } from './EventRetention';
import { NETWORK_CHANNEL, RENDERS_CHANNEL } from '@bkb/protocol';
import type { AgentSnapshot } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { Console } from './Console';
import { NativeControls } from './NativeControls';
export function LogTools({
  view,
  snapshot,
  selection,
  run,
  report,
}: {
  view: 'console' | 'native-logs';
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  report: (message: string) => void;
}): React.JSX.Element {
  const layer = view === 'native-logs' ? 'native' : 'console';
  const scope = {
    workspaceId: selection.project?.workspaceId ?? '',
    targetId: selection.targetId,
    deviceId: selection.deviceId,
    metroEndpoint: selection.metroEndpoint,
    layer,
  } as const;
  return (
    <Console
      key={JSON.stringify(scope)}
      scope={JSON.stringify(scope)}
      events={selection.events.filter(
        (event) => event.channel !== NETWORK_CHANNEL && event.channel !== RENDERS_CHANNEL,
      )}
      project={selection.project}
      report={report}
      layer={layer}
      clear={() => {
        void run(() => window.bkb.clearEvents(scope));
      }}
      toolbar={
        <>
          <EventRetention
            state={snapshot.eventRetention?.find(
              (state) => state.workspaceId === scope.workspaceId,
            )}
          />
          {layer === 'native' ? (
            <NativeControls
              snapshot={snapshot}
              workspaceId={scope.workspaceId}
              targetId={scope.targetId}
              deviceId={scope.deviceId}
              run={run}
            />
          ) : null}
        </>
      }
    />
  );
}
