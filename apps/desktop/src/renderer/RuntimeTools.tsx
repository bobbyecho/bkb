import type { ReactNode } from 'react';
import type { AgentSnapshot, Target } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { matchesSelectedMetro } from './selection-filters';
import { Storage } from './Storage';
import { Network } from './Network';
import { useCapturePause } from './use-capture-pause';
import { ReRenders } from './ReRenders';
import { ReactQuery } from './ReactQuery';
import { Zustand } from './Zustand';
import { Sqlite } from './Sqlite';
import { sqliteFilesFor } from './sqlite-model';
import { pluginDrops } from './plugin-drops';
import {
  QUERY_CACHE_CHANNEL,
  RENDERS_CHANNEL,
  SQLITE_CHANNEL,
  STATE_STORES_CHANNEL,
} from '@bkb/protocol';
import { NETWORK_CHANNEL } from '@bkb/protocol';

export function RuntimeTools({
  view,
  snapshot,
  selection,
  run,
  connect,
}: {
  view: 'storage' | 'network' | 'renders' | 'zustand' | 'react-query' | 'sqlite';
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  // The header's Connect button, for tools that offer it while no app runs.
  connect: ReactNode;
}): React.JSX.Element {
  const targets = selectedTargets(snapshot, selection);
  const key = runtimeScopeKey(selection);
  const networkPause = useCapturePause(
    snapshot,
    selection.project?.workspaceId ?? '',
    'network',
    run,
  );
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
  if (view === 'react-query' || view === 'zustand')
    return (
      <StateTool
        view={view}
        scopeKey={key + ':' + targets[0]?.runtimeInstanceId}
        snapshot={snapshot}
        target={targets[0]}
        clearHistory={clearHistory}
      />
    );
  if (view === 'sqlite')
    return (
      <Sqlite
        key={key + ':' + targets[0]?.runtimeInstanceId}
        target={targets[0]}
        events={snapshot.events}
        files={sqliteFilesFor(snapshot.sqliteFiles, targets[0])}
        clear={() => clearHistory(SQLITE_CHANNEL)}
        dropped={pluginDrops(snapshot, targets[0], 'sqlite')}
        connect={connect}
      />
    );
  if (view === 'network')
    return (
      <Network
        key={key + ':' + targets[0]?.runtimeInstanceId}
        target={targets[0]}
        events={snapshot.events}
        clear={() => void clearHistory(NETWORK_CHANNEL)}
        pause={networkPause}
        connect={connect}
      />
    );
  return (
    <Storage
      key={key}
      workspaceId={selection.project?.workspaceId ?? ''}
      targetId={providerTarget(snapshot, selection.project?.workspaceId)?.id ?? 'all'}
    />
  );
}

function StateTool({
  view,
  scopeKey,
  snapshot,
  target,
  clearHistory,
}: {
  view: 'zustand' | 'react-query';
  scopeKey: string;
  snapshot: AgentSnapshot;
  target: Target | undefined;
  clearHistory: (channel: string) => Promise<void>;
}): React.JSX.Element {
  if (view === 'react-query')
    return (
      <ReactQuery
        key={scopeKey}
        target={target}
        events={snapshot.events}
        clear={() => clearHistory(QUERY_CACHE_CHANNEL)}
        dropped={pluginDrops(snapshot, target, 'queryCache')}
      />
    );
  return (
    <Zustand
      key={scopeKey}
      target={target}
      events={snapshot.events}
      clear={() => void clearHistory(STATE_STORES_CHANNEL)}
      dropped={pluginDrops(snapshot, target, 'stateStores')}
    />
  );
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

// The project's connection that serves Storage, live ones first. The SDK opens it by itself,
// so the tool uses it without the developer picking an app.
function providerTarget(
  snapshot: AgentSnapshot,
  workspaceId: string | undefined,
): Target | undefined {
  const matching = snapshot.targets.filter(
    (target) =>
      target.workspaceId === workspaceId &&
      (target.capabilities?.storage?.status ?? 'unavailable') !== 'unavailable',
  );
  return matching.find((target) => target.status === 'connected') ?? matching[0];
}
