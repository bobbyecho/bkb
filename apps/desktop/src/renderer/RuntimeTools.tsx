import type { AgentSnapshot, Target } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { matchesSelectedMetro } from './selection-filters';
import { Images } from './Images';
import { Storage } from './Storage';
import { Network } from './Network';
import { useCapturePause } from './use-capture-pause';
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
  const targets = selectedTargets(snapshot, selection);
  const key = runtimeScopeKey(selection);
  const networkPause = useCapturePause(
    snapshot,
    selection.project?.workspaceId ?? '',
    'network',
    run,
  );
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
        pause={networkPause}
      />
    );
  if (view === 'storage')
    return (
      <Storage
        key={key}
        workspaceId={selection.project?.workspaceId ?? ''}
        targetId={providerTarget(snapshot, selection.project?.workspaceId, 'storage')?.id ?? 'all'}
      />
    );
  const images = providerTarget(snapshot, selection.project?.workspaceId, 'images');
  return (
    <Images
      key={key}
      targetId={images?.id ?? 'all'}
      sessions={(snapshot.images ?? []).filter((session) => session.scope.targetId === images?.id)}
    />
  );
}

function selectedTargets(
  snapshot: AgentSnapshot,
  selection: ReturnType<typeof useSelection>,
): Target[] {
  return snapshot.targets.filter(
    (target) =>
      target.workspaceId === selection.project?.workspaceId &&
      target.id === selection.targetId &&
      matchesSelectedMetro(target, selection.metroEndpoint) &&
      (selection.deviceId === 'all' ||
        (selection.deviceId === 'unbound'
          ? !target.deviceId
          : target.deviceId === selection.deviceId)),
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

// The project's connection that serves one diagnostic tool, live ones first. The SDK opens it
// by itself, so the tool uses it without the developer picking an app.
function providerTarget(
  snapshot: AgentSnapshot,
  workspaceId: string | undefined,
  capability: 'storage' | 'images',
): Target | undefined {
  const matching = snapshot.targets.filter(
    (target) =>
      target.workspaceId === workspaceId &&
      (target.capabilities?.[capability]?.status ?? 'unavailable') !== 'unavailable',
  );
  return matching.find((target) => target.status === 'connected') ?? matching[0];
}
