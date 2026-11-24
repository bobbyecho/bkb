import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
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

export interface AndroidIdentity {
  name: string;
  osVersion: string;
}

const PROPERTIES = [
  'ro.product.manufacturer',
  'ro.product.marketname',
  'ro.product.model',
  'ro.boot.qemu.avd_name',
  'ro.build.version.release',
] as const;

function title(words: string): string {
  return words
    .split('_')
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() + word.slice(1))
    .join(' ');
}

// "pixel_9_pro" and "pixel_9_pro_android_16" both read "Pixel 9 Pro".
export function avdTitle(name: string): string {
  return title(name.replace(/_(android|api)_?\d+.*$/i, ''));
}

// Brand, model and Android version from getprop output; `avdModel` is the emulator's
// hardware profile (config.ini hw.device.name) when the device is an emulator.
export function androidIdentity(
  properties: Record<string, string>,
  avdModel?: string,
): AndroidIdentity | undefined {
  const release = properties['ro.build.version.release'];
  const avd = properties['ro.boot.qemu.avd_name'];
  const model = properties['ro.product.marketname'] || properties['ro.product.model'];
  const brand = properties['ro.product.manufacturer'];
  const name = avd
    ? title(avdModel ?? '') || avdTitle(avd)
    : model &&
        brand &&
        !/^google$/i.test(brand) &&
        !model.toLowerCase().includes(brand.toLowerCase())
      ? `${title(brand.toLowerCase())} ${model}`
      : model;
  return name && release ? { name, osVersion: release } : undefined;
}

export function parseProperties(output: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of output.split('\n')) {
    const match = /^\[([^\]]+)\]: \[(.*)\]$/.exec(line.trim());
    if (match?.[1] && PROPERTIES.includes(match[1] as (typeof PROPERTIES)[number]))
      result[match[1]] = match[2] ?? '';
  }
  return result;
}

async function avdHardwareName(avd: string): Promise<string | undefined> {
  const home =
    process.env.ANDROID_AVD_HOME ??
    join(process.env.ANDROID_USER_HOME ?? join(homedir(), '.android'), 'avd');
  try {
    const config = await readFile(join(home, `${avd}.avd`, 'config.ini'), 'utf8');
    return /^hw\.device\.name\s*=\s*(\S+)/m.exec(config)?.[1];
  } catch {
    return undefined;
  }
}

async function identify(device: Device): Promise<Device> {
  if (device.status !== 'connected') return device;
  try {
    const { stdout } = await execute(
      'adb',
      ['-s', device.id.slice(8), 'shell', 'getprop'],
      commandOptions,
    );
    const properties = parseProperties(stdout);
    const avd = properties['ro.boot.qemu.avd_name'];
    const identity = androidIdentity(properties, avd ? await avdHardwareName(avd) : undefined);
    return identity ? { ...device, ...identity } : device;
  } catch {
    return device;
  }
}

export async function androidDevices(): Promise<Device[]> {
  const { stdout } = await execute('adb', ['devices', '-l'], commandOptions);
  return Promise.all(parseAdbDevices(stdout).map(identify));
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
