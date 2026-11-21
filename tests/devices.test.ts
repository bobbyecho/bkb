import { expect, it } from 'vitest';
import { parseAdbDevices } from '../packages/agent/src/devices';

it('keeps unauthorized and offline devices distinct from connected emulators', () => {
  const devices = parseAdbDevices(
    'List of devices attached\nemulator-5554 device model:Pixel_8\nphysical-one unauthorized\nphysical-two offline\n',
  );
  expect(devices.map((device) => device.status)).toEqual([
    'connected',
    'unauthorized',
    'disconnected',
  ]);
  expect(devices[0]?.kind).toBe('emulator');
  expect(devices[0]?.name).toBe('Pixel 8');
});
