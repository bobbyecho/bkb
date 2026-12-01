import type { AgentSnapshot, AppBuildState } from '@bkb/protocol';

export function appBuild(
  snapshot: AgentSnapshot,
  workspaceId: string | undefined,
): AppBuildState | undefined {
  return snapshot.appBuilds?.find((state) => state.workspaceId === workspaceId);
}

export function buildApp(
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
  workspaceId: string,
  deviceId: string,
  rebuild = false,
): void {
  void run(() => window.bkb.buildApp(workspaceId, deviceId, rebuild));
}
