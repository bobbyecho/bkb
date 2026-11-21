import type { Project, Target } from '@bkb/protocol';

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

export type TargetLike = Pick<
  Target,
  'id' | 'workspaceId' | 'appId' | 'kind' | 'source' | 'status' | 'deviceId' | 'metroEndpoint'
> & { binding?: { deviceId: string } | undefined };

// Runtimes the header can offer for a project, Metro and device selection: live app
// runtimes only. A runtime counts for a device when it reports or is bound to it.
export function runtimeCandidates<T extends TargetLike>(
  targets: T[],
  workspaceId: string,
  deviceId: string,
  metroEndpoint: string,
): T[] {
  return targets.filter(
    (target) =>
      target.workspaceId === workspaceId &&
      target.kind !== 'bundler' &&
      target.status === 'connected' &&
      (metroEndpoint === 'all' ||
        (metroEndpoint === 'unbound'
          ? !target.metroEndpoint
          : target.metroEndpoint === metroEndpoint || !target.metroEndpoint)) &&
      (deviceId === 'all' ||
        (deviceId === 'unbound'
          ? !target.deviceId && !target.binding
          : runtimeDevice(target) === deviceId || !runtimeDevice(target))),
  );
}

export function runtimeDevice(target: TargetLike): string | undefined {
  return target.binding?.deviceId ?? target.deviceId;
}

// The effective runtime: an explicit live choice wins; otherwise follow the only live
// runtime, or the live replacement of a reloaded app (same app ID); else all runtimes.
export function resolveRuntime(
  targets: TargetLike[],
  candidates: TargetLike[],
  storedTargetId: string,
): string {
  if (candidates.some((target) => target.id === storedTargetId)) return storedTargetId;
  if (candidates.length === 1) return candidates[0]?.id ?? 'all';
  const previous = targets.find((target) => target.id === storedTargetId);
  const replacements = previous
    ? candidates.filter((target) => target.appId === previous.appId)
    : [];
  return replacements.length === 1 ? (replacements[0]?.id ?? 'all') : 'all';
}
