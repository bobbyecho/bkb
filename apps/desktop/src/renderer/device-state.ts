import type { AgentSnapshot } from '@bkb/protocol';

export type DeviceState =
  | { kind: 'none' }
  | { kind: 'ready'; id: string; name: string }
  | { kind: 'unavailable'; reason: 'missing' | 'offline' | 'unauthorized'; name?: string };

// What the header's device is right now. With "all devices" selected, the only connected device
// stands in for it; several connected devices leave nothing chosen.
export function deviceState(snapshot: AgentSnapshot, selectedDeviceId: string): DeviceState {
  const connected = snapshot.devices.filter((device) => device.status === 'connected');
  const id = selectedDeviceId.includes(':')
    ? selectedDeviceId
    : connected.length === 1
      ? connected[0]?.id
      : undefined;
  if (!id) return connected.length ? { kind: 'none' } : { kind: 'unavailable', reason: 'missing' };
  const device = snapshot.devices.find((entry) => entry.id === id);
  if (!device) return { kind: 'unavailable', reason: 'missing' };
  if (device.status === 'connected') return { kind: 'ready', id, name: device.name };
  return {
    kind: 'unavailable',
    reason: device.status === 'unauthorized' ? 'unauthorized' : 'offline',
    name: device.name,
  };
}

// The device Connect and Build & install act on: the header's device when it is connected.
export function launchDevice(
  snapshot: AgentSnapshot,
  selectedDeviceId: string,
): { id: string; name: string } | undefined {
  const state = deviceState(snapshot, selectedDeviceId);
  return state.kind === 'ready' ? { id: state.id, name: state.name } : undefined;
}
