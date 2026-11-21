import type { Project } from '@bkb/protocol';

export interface WorkspaceContext {
  deviceId: string;
  targetId: string;
  metroEndpoint: string;
}
export function resolveSelectedProject(
  projects: Project[],
  workspaceId: string,
): Project | undefined {
  if (workspaceId) return projects.find((project) => project.workspaceId === workspaceId);
  return projects.length === 1 ? projects[0] : undefined;
}
export function rememberWorkspaceContext(
  previous: Array<WorkspaceContext & { workspaceId: string }>,
  workspaceId: string,
  context: WorkspaceContext,
): Array<WorkspaceContext & { workspaceId: string }> {
  return [
    ...previous.filter((entry) => entry.workspaceId !== workspaceId),
    { workspaceId, ...context },
  ].slice(-32);
}
