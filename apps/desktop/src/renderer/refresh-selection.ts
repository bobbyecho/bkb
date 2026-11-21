import type { AgentSnapshot, RefreshRequest } from '@bkb/protocol';
export function refreshSelection(
  snapshot: AgentSnapshot,
  workspaceId: string,
  targetId: string,
  endpoint: string,
): { request?: RefreshRequest; label: string } {
  const project = snapshot.projects.find((project) => project.workspaceId === workspaceId);
  if (!project) return { label: 'Connect a project to Refresh.' };
  const connected = snapshot.targets.some(
    (target) =>
      target.workspaceId === workspaceId &&
      target.kind !== 'bundler' &&
      target.status === 'connected',
  );
  if (!connected) return { label: 'No app is connected. Press Connect to open it.' };
  if (targetId !== 'all') {
    const target = snapshot.targets.find(
      (target) => target.id === targetId && target.workspaceId === workspaceId,
    );
    if (!target || target.status !== 'connected') return { label: 'Select a connected runtime.' };
    if (target.capabilities?.refresh?.status !== 'available')
      return {
        label:
          target.capabilities?.refresh?.reason ??
          'This runtime has no SDK reload callback. Select one Metro with All runtimes to broadcast.',
      };
    return {
      request: {
        scope: 'runtime',
        workspaceId,
        targetId,
        runtimeInstanceId: target.runtimeInstanceId,
      },
      label: 'Selected runtime: ' + target.name,
    };
  }
  if (!project.metroEndpoints.includes(endpoint))
    return { label: 'Select one runtime or one Metro endpoint to Refresh.' };
  return {
    request: { scope: 'metro', workspaceId, endpoint },
    label: 'All clients of ' + endpoint + ', including clients outside the device filter.',
  };
}
