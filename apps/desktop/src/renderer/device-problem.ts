import type { DeviceState } from './device-state';

export interface DeviceProblem {
  title: string;
  hint: string;
}

type Unavailable = Extract<DeviceState, { kind: 'unavailable' }>;

// The one-line form of a problem, for a tooltip; undefined while the device is usable.
export function deviceReason(state: DeviceState): string | undefined {
  if (state.kind !== 'unavailable') return undefined;
  const { title, hint } = deviceProblem(state, false);
  return `${title}. ${hint}`;
}

// What the panel and the Connect button tell the user when the selected device cannot be used.
// `lost` marks a device whose screen was showing a moment ago.
export function deviceProblem(state: Unavailable, lost: boolean): DeviceProblem {
  const device = state.name ?? 'the device';
  if (state.reason === 'unauthorized')
    return {
      title: 'Device is not authorized',
      hint: 'Accept the USB debugging prompt on the phone.',
    };
  if (lost)
    return {
      title: 'Screen lost',
      hint: `${device} stopped responding. Start it again, or select another device in the header.`,
    };
  if (state.reason === 'offline')
    return {
      title: 'Device is offline',
      hint: `Start ${device} again, or select another device in the header.`,
    };
  return {
    title: 'Device not found',
    hint: 'Start an emulator or connect a phone, then select it in the header.',
  };
}
