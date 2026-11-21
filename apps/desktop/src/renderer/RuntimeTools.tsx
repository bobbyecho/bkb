import type { AgentSnapshot } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { matchesSelectedMetro } from './selection-filters';
import { Images } from './Images';
import { Storage } from './Storage';
import { Network } from './Network';
import { ReRenders } from './ReRenders';
import { RENDERS_CHANNEL } from '@bkb/protocol';
import { NETWORK_CHANNEL } from '@bkb/protocol';

export function RuntimeTools({
  view,
  snapshot,
  selection,
  run,
}: {
  view: 'images' | 'storage' | 'network' | 'renders';
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const targets = snapshot.targets.filter(
    (target) =>
      target.workspaceId === selection.project?.workspaceId &&
      target.id === selection.targetId &&
      matchesSelectedMetro(target, selection.metroEndpoint) &&
      (selection.deviceId === 'all' ||
        (selection.deviceId === 'unbound'
          ? !target.deviceId
          : target.deviceId === selection.deviceId)),
  );
  const key = runtimeScopeKey(selection);
  const clearHistory = (channel: string): void => {
    void run(() =>
      window.bkb.clearEvents({
        workspaceId: selection.project?.workspaceId ?? '',
        targetId: targets[0]?.id ?? 'all',
        deviceId: selection.deviceId,
        metroEndpoint: selection.metroEndpoint,
        layer: 'console',
        channel,
      }),
    );
  };
  if (view === 'renders')
    return (
      <ReRenders
        key={key + ':' + targets[0]?.runtimeInstanceId}
        target={targets[0]}
        session={snapshot.renders?.find(
          (session) =>
            session.targetId === targets[0]?.id &&
            session.runtimeInstanceId === targets[0]?.runtimeInstanceId,
        )}
        events={snapshot.events}
        run={run}
        clear={() => clearHistory(RENDERS_CHANNEL)}
      />
    );
  if (view === 'network')
    return (
      <Network
        key={key + ':' + targets[0]?.runtimeInstanceId}
        target={targets[0]}
        events={snapshot.events}
        clear={() => clearHistory(NETWORK_CHANNEL)}
      />
    );
  if (view === 'storage')
    return (
      <Storage
        key={key}
        workspaceId={selection.project?.workspaceId ?? ''}
        targetId={targets[0]?.id ?? 'all'}
      />
    );
  return (
    <Images
      key={key}
      targetId={selection.targetId}
      sessions={(snapshot.images ?? []).filter((session) =>
        targets.some((target) => target.id === session.scope.targetId),
      )}
    />
  );
}

function runtimeScopeKey(selection: ReturnType<typeof useSelection>): string {
  return JSON.stringify([
    selection.project?.workspaceId,
    selection.targetId,
    selection.deviceId,
    selection.metroEndpoint,
  ]);
}
