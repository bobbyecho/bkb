import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { Device } from '@bkb/protocol';
import { parseJsonFrame } from '@bkb/protocol';
import type { SessionStore } from './store';

const execute = promisify(execFile);
const commandOptions = { timeout: 8000, maxBuffer: 1024 * 1024 };
const simulatorSchema = z.object({
  devices: z.record(
    z.string(),
    z.array(
      z.object({
        udid: z.string(),
        name: z.string(),
        state: z.string(),
        isAvailable: z.boolean().optional(),
      }),
    ),
  ),
});

export function parseAdbDevices(output: string): Device[] {
  return output
    .split('\n')
    .slice(1)
    .flatMap((line) => {
      const [serial, state] = line.trim().split(/\s+/);
      if (!serial || !state) return [];
      const model = /model:(\S+)/.exec(line)?.[1]?.replaceAll('_', ' ');
      return [
        {
          id: `android:${serial}`,
          name: model ?? serial,
          platform: 'android' as const,
          kind: serial.startsWith('emulator-') ? ('emulator' as const) : ('physical' as const),
          status:
            state === 'device'
              ? ('connected' as const)
              : state === 'unauthorized'
                ? ('unauthorized' as const)
                : ('disconnected' as const),
        },
      ];
    });
}

export async function androidDevices(): Promise<Device[]> {
  const { stdout } = await execute('adb', ['devices', '-l'], commandOptions);
  return parseAdbDevices(stdout);
}

async function iosSimulators(): Promise<Device[]> {
  if (process.platform !== 'darwin') return [];
  const { stdout } = await execute(
    'xcrun',
    ['simctl', 'list', 'devices', 'available', '-j'],
    commandOptions,
  );
  const catalog = simulatorSchema.parse(parseJsonFrame(stdout));
  return Object.entries(catalog.devices).flatMap(([runtime, devices]) =>
    devices.map((device): Device => ({
      id: `ios:${device.udid}`,
      name: device.name,
      platform: 'ios',
      kind: 'simulator',
      status: device.state === 'Booted' ? 'connected' : 'disconnected',
      osVersion: runtime.split('iOS-')[1]?.replaceAll('-', '.') ?? runtime,
    })),
  );
}

export async function refreshDevices(store: SessionStore): Promise<void> {
  // Desktop smokes set this so their results do not depend on the developer's devices.
  if (process.env.BKB_DEVICE_DISCOVERY === '0') {
    store.devices = [];
    return;
  }
  const results = await Promise.allSettled([androidDevices(), iosSimulators()]);
  store.devices = [];
  for (const [index, result] of results.entries()) {
    if (result.status === 'fulfilled') store.devices.push(...result.value);
    else
      store.notice(
        `${index === 0 ? 'Android' : 'iOS Simulator'} discovery unavailable. Check installed tooling and device permissions.`,
      );
  }
}
