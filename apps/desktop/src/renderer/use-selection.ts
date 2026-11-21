import { matchesEventScope } from '@bkb/protocol';
import {
  resolveRuntime,
  resolveSelectedProject,
  rememberWorkspaceContext,
  runtimeCandidates,
  runtimeDevice,
} from './workspace-context';
import type { WorkspaceContext } from './workspace-context';
import { usePresentation } from './use-presentation';
import { useMemo, useEffect } from 'react';
import type { AgentSnapshot, LogEvent, Target } from '@bkb/protocol';

export function useSelection(snapshot: AgentSnapshot | undefined) {
  const { preferences, update, error } = usePresentation();
  const workspaceId = preferences.workspaceId;
  const project = resolveSelectedProject(snapshot?.projects ?? [], workspaceId);
  // A removed project leaves the selection so a remaining project can be chosen.
  const removed =
    !!snapshot &&
    !!workspaceId &&
    !snapshot.projects.some((entry) => entry.workspaceId === workspaceId);
  useEffect(() => {
    if (removed && !error) update((previous) => ({ ...previous, workspaceId: '' }));
  }, [removed, error]);
  useEffect(() => {
    if (project && !workspaceId && !error)
      update((previous) => ({ ...previous, workspaceId: project.workspaceId }));
  }, [project?.workspaceId, workspaceId, error]);
  const owner = project?.workspaceId ?? workspaceId;
  const stored = preferences.contexts.find((entry) => entry.workspaceId === owner) ?? {
    deviceId: 'all',
    targetId: 'all',
    metroEndpoint: 'all',
  };
  const { deviceId } = stored;
  const { metroEndpoint, metroTarget } = metroScope(project?.metroEndpoints ?? [], stored);
  const targets = snapshot?.targets ?? [];
  const runtimes = runtimeCandidates(targets, owner, deviceId, metroEndpoint);
  const targetId = resolveRuntime(targets, runtimes, stored.targetId);
  const updateContext = (next: Partial<WorkspaceContext>): void =>
    update((previous) => ({
      ...previous,
      contexts: rememberWorkspaceContext(previous.contexts, owner, {
        deviceId,
        targetId: stored.targetId,
        metroEndpoint: stored.metroEndpoint,
        ...next,
      }),
    }));
  const events = useMemo(
    () =>
      scopedEvents(
        snapshot,
        project?.workspaceId ?? '',
        { deviceId, targetId, metroEndpoint },
        runtimes,
      ),
    [snapshot, project, deviceId, targetId, metroEndpoint, runtimes],
  );
  return {
    project,
    workspaceId: project?.workspaceId ?? workspaceId,
    events,
    deviceId,
    targetId,
    runtimes,
    metroEndpoint,
    metroTarget,
    selectProject: (id: string): void => {
      update((previous) => ({ ...previous, workspaceId: id }));
    },
    selectDevice: (id: string): void => {
      updateContext({ deviceId: id, targetId: 'all' });
    },
    selectTarget: (targetId: string): void => updateContext({ targetId }),
    selectMetro: (endpoint: string): void => {
      updateContext({ metroEndpoint: endpoint, targetId: 'all' });
    },
  };
}

// With one registered Metro the header hides the Metro selector: logs are not filtered by
// Metro, and Assets/Refresh use that endpoint implicitly. Several Metros need a choice.
function metroScope(
  endpoints: string[],
  stored: { metroEndpoint: string },
): { metroEndpoint: string; metroTarget: string } {
  if (endpoints.length > 1)
    return { metroEndpoint: stored.metroEndpoint, metroTarget: stored.metroEndpoint };
  return { metroEndpoint: 'all', metroTarget: endpoints[0] ?? stored.metroEndpoint };
}

// Console events for the header selection. Events without a device ID (sent before binding,
// or from a runtime that never reported one) belong to the device when their runtime is
// offered for it; Metro output is combined with the selected runtime's logs.
function scopedEvents(
  snapshot: AgentSnapshot | undefined,
  workspaceId: string,
  scope: { deviceId: string; targetId: string; metroEndpoint: string },
  runtimes: Target[],
): LogEvent[] {
  const targets = snapshot?.targets ?? [];
  return (snapshot?.events ?? []).filter((event) => {
    const attributed =
      !event.deviceId &&
      targets.some(
        (target) =>
          target.id === event.targetId &&
          (runtimeDevice(target) === scope.deviceId || runtimes.includes(target)),
      );
    return matchesEventScope(event, {
      workspaceId,
      targetId: event.source === 'metro' ? 'all' : scope.targetId,
      deviceId: attributed ? 'all' : scope.deviceId,
      metroEndpoint: scope.metroEndpoint,
      layer: event.source === 'native' ? 'native' : 'console',
    });
  });
}
