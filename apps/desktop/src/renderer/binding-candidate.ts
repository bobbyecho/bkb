import type { AgentSnapshot, NativeAction } from '@bkb/protocol';

// The verification BKB can start on its own for the selected app and device, or nothing
// when the app, the device or the SDK cannot take part (or is already verified).
export function bindingCandidate(
  snapshot: AgentSnapshot,
  workspaceId: string,
  targetId: string,
  deviceId: string,
): NativeAction | undefined {
  const target = snapshot.targets.find(
    (entry) => entry.id === targetId && entry.workspaceId === workspaceId,
  );
  const device = snapshot.devices.find((entry) => entry.id === deviceId);
  if (!target || !device) return undefined;
  if (target.source !== 'sdk' || target.status !== 'connected' || target.binding) return undefined;
  if (device.status !== 'connected') return undefined;
  if (device.platform === 'ios' && device.kind !== 'simulator') return undefined;
  const capability = target.capabilities?.nativeBinding;
  if (!capability || capability.status === 'unavailable') return undefined;
  return { operation: 'verify', workspaceId, targetId, deviceId };
}
