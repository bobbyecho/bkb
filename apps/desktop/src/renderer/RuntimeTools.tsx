import type { AgentSnapshot, Target } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { matchesSelectedMetro } from './selection-filters';
import { Images } from './Images';
import { Storage } from './Storage';
import { Network } from './Network';
import { useCapturePause } from './use-capture-pause';
import type { CapturePause } from './use-capture-pause';
import { ReRenders } from './ReRenders';
import { ReactQuery } from './ReactQuery';
import { Zustand } from './Zustand';
import { QUERY_CACHE_CHANNEL, RENDERS_CHANNEL, STATE_STORES_CHANNEL } from '@bkb/protocol';
import { NETWORK_CHANNEL } from '@bkb/protocol';

export function RuntimeTools({
  view,
  snapshot,
  selection,
  run,
}: {
  view: 'images' | 'storage' | 'network' | 'renders' | 'zustand' | 'react-query';
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const targets = selectedTargets(snapshot, selection);
  const key = runtimeScopeKey(selection);
  const pauses = useToolPauses(snapshot, selection.project?.workspaceId ?? '', run);
  const clearHistory = clearHistoryFor(selection, targets[0]?.id ?? 'all', run);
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
        clear={() => void clearHistory(RENDERS_CHANNEL)}
      />
    );
  if (view === 'react-query')
    return (
      <ReactQuery
        key={key + ':' + targets[0]?.runtimeInstanceId}
        target={targets[0]}
        events={snapshot.events}
        pause={pauses.queryCache}
        clear={() => clearHistory(QUERY_CACHE_CHANNEL)}
      />
    );
  if (view === 'zustand')
    return (
      <Zustand
        key={key + ':' + targets[0]?.runtimeInstanceId}
        target={targets[0]}
        events={snapshot.events}
        pause={pauses.stateStores}
        clear={() => void clearHistory(STATE_STORES_CHANNEL)}
      />
    );
  if (view === 'network')
    return (
      <Network
        key={key + ':' + targets[0]?.runtimeInstanceId}
        target={targets[0]}
        events={snapshot.events}
        clear={() => void clearHistory(NETWORK_CHANNEL)}
        pause={pauses.network}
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

// The Pause control of each tool that has one, kept together because hooks cannot be called
// conditionally.
function useToolPauses(
  snapshot: AgentSnapshot,
  workspaceId: string,
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
): Record<'network' | 'stateStores' | 'queryCache', CapturePause> {
  return {
    network: useCapturePause(snapshot, workspaceId, 'network', run),
    stateStores: useCapturePause(snapshot, workspaceId, 'stateStores', run),
    queryCache: useCapturePause(snapshot, workspaceId, 'queryCache', run),
  };
}

// Clears the retained events of one channel for the selected runtime, in the agent.
function clearHistoryFor(
  selection: ReturnType<typeof useSelection>,
  targetId: string,
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
): (channel: string) => Promise<void> {
  return (channel) =>
    run(() =>
      window.bkb.clearEvents({
        workspaceId: selection.project?.workspaceId ?? '',
        targetId,
        deviceId: selection.deviceId,
        metroEndpoint: selection.metroEndpoint,
        layer: 'console',
        channel,
      }),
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
