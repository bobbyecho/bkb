import { matchesEventScope } from '@bkb/protocol';
import { resolveSelectedProject, rememberWorkspaceContext } from './workspace-context';
import type { WorkspaceContext } from './workspace-context';
import { usePresentation } from './use-presentation';
import { useMemo, useEffect } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';

export function useSelection(snapshot: AgentSnapshot | undefined) {
  const { preferences, update, error } = usePresentation();
  const workspaceId = preferences.workspaceId;
  const project = resolveSelectedProject(snapshot?.projects ?? [], workspaceId);
  useEffect(() => {
    if (project && !workspaceId && !error)
      update((previous) => ({ ...previous, workspaceId: project.workspaceId }));
  }, [project?.workspaceId, workspaceId, error]);
  const owner = project?.workspaceId ?? workspaceId;
  const { deviceId, targetId, metroEndpoint } = preferences.contexts.find(
    (entry) => entry.workspaceId === owner,
  ) ?? {
    deviceId: 'all',
    targetId: 'all',
    metroEndpoint: 'all',
  };
  const updateContext = (next: Partial<WorkspaceContext>): void =>
    update((previous) => ({
      ...previous,
      contexts: rememberWorkspaceContext(previous.contexts, owner, {
        deviceId,
        targetId,
        metroEndpoint,
        ...next,
      }),
    }));
  const events = useMemo(
    () =>
      (snapshot?.events ?? []).filter((event) => {
        return matchesEventScope(event, {
          workspaceId: project?.workspaceId ?? '',
          targetId,
          deviceId,
          metroEndpoint,
          layer: event.source === 'native' ? 'native' : 'console',
        });
      }),
    [snapshot, project, deviceId, targetId, metroEndpoint],
  );
  return {
    project,
    workspaceId: project?.workspaceId ?? workspaceId,
    events,
    deviceId,
    targetId,
    metroEndpoint,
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
