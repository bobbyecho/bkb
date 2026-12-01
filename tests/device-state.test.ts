import { describe, expect, it } from 'vitest';
import type { AgentSnapshot, Device } from '../packages/protocol/src/models';
import { deviceState, launchDevice } from '../apps/desktop/src/renderer/device-state';
import { deviceProblem } from '../apps/desktop/src/renderer/device-problem';

const emulator: Device = {
  id: 'android:emulator-5554',
  name: 'Pixel 7',
  platform: 'android',
  kind: 'emulator',
  status: 'connected',
};
const snapshotOf = (...devices: Device[]): AgentSnapshot => ({ devices }) as AgentSnapshot;

describe('deviceState', () => {
  it('is ready for a connected device that is selected', () => {
    expect(deviceState(snapshotOf(emulator), emulator.id)).toEqual({
      kind: 'ready',
      id: emulator.id,
      name: 'Pixel 7',
    });
  });

  it('reports a selected device that is no longer listed as missing', () => {
    expect(deviceState(snapshotOf(), emulator.id)).toEqual({
      kind: 'unavailable',
      reason: 'missing',
    });
  });

  it('separates an offline device from one that needs authorization', () => {
    const offline = { ...emulator, status: 'disconnected' as const };
    const locked = { ...emulator, status: 'unauthorized' as const };
    expect(deviceState(snapshotOf(offline), emulator.id)).toMatchObject({ reason: 'offline' });
    expect(deviceState(snapshotOf(locked), emulator.id)).toMatchObject({
      reason: 'unauthorized',
    });
  });

  it('uses the only connected device when all devices are selected', () => {
    expect(deviceState(snapshotOf(emulator), 'all')).toMatchObject({ kind: 'ready' });
    const second = { ...emulator, id: 'android:emulator-5556' };
    expect(deviceState(snapshotOf(emulator, second), 'all')).toEqual({ kind: 'none' });
  });

  it('reports no device found when nothing is connected', () => {
    expect(deviceState(snapshotOf(), 'all')).toMatchObject({ reason: 'missing' });
  });
});

describe('launchDevice', () => {
  it('acts only on a connected device', () => {
    expect(launchDevice(snapshotOf(emulator), emulator.id)).toEqual({
      id: emulator.id,
      name: 'Pixel 7',
    });
    expect(launchDevice(snapshotOf(), emulator.id)).toBeUndefined();
    const offline = { ...emulator, status: 'disconnected' as const };
    expect(launchDevice(snapshotOf(offline), emulator.id)).toBeUndefined();
  });
});

describe('deviceProblem', () => {
  it('says the screen was lost only for a device that was showing', () => {
    const state = { kind: 'unavailable', reason: 'missing' } as const;
    expect(deviceProblem(state, false).title).toBe('Device not found');
    expect(deviceProblem(state, true).title).toBe('Screen lost');
  });

  it('asks for the USB debugging prompt when the phone is not authorized', () => {
    const state = { kind: 'unavailable', reason: 'unauthorized', name: 'Pixel' } as const;
    expect(deviceProblem(state, true).hint).toContain('USB debugging');
  });
});
