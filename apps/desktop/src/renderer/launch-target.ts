import type { AgentSnapshot, AppBuildState } from '@bkb/protocol';

// The device Connect and Build & install act on: the header's device, or the only
// connected device when the header shows all devices.
export function launchDevice(
  snapshot: AgentSnapshot,
  selectedDeviceId: string,
): { id: string; name: string } | undefined {
  const connected = snapshot.devices.filter((device) => device.status === 'connected');
  const id = selectedDeviceId.includes(':')
    ? selectedDeviceId
    : connected.length === 1
      ? connected[0]?.id
      : undefined;
  if (!id) return undefined;
  return { id, name: snapshot.devices.find((device) => device.id === id)?.name ?? id };
}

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
