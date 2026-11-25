import { join } from 'node:path';
import type { Device } from '@bkb/protocol';
import { readJsonFile } from './json-file';
import { runNative } from './native/platform';
import type { RunNative } from './native/types';

// The major version of the Expo package the project has installed, or undefined.
export async function installedExpoMajor(root: string): Promise<number | undefined> {
  const manifest = (await readJsonFile(join(root, 'node_modules/expo/package.json'))) as
    { version?: unknown } | undefined;
  const major = Number(String(manifest?.version).split('.')[0]);
  return Number.isInteger(major) ? major : undefined;
}

// The name Expo CLI lists for an Android device: the AVD name of an emulator, the adb model
// of a phone (as `adb devices -l` prints it, underscores kept).
export async function expoAndroidName(serial: string, run: RunNative): Promise<string | undefined> {
  if (serial.startsWith('emulator-')) {
    const output = await run('adb', ['-s', serial, 'emu', 'avd', 'name']).catch(() => '');
    return output.split('\n')[0]?.trim() || undefined;
  }
  const listing = await run('adb', ['devices', '-l']).catch(() => '');
  const line = listing.split('\n').find((entry) => entry.trim().split(/\s+/)[0] === serial);
  return line ? /model:(\S+)/.exec(line)?.[1] : undefined;
}

// What `expo run:android --device` accepts for this device. Expo CLI before SDK 58 looks the
// argument up by name only; SDK 58 and later also take the adb serial, which is unambiguous.
export async function expoDeviceArgument(
  root: string,
  device: Device,
  run: RunNative = runNative,
  expoMajor: (root: string) => Promise<number | undefined> = installedExpoMajor,
): Promise<string> {
  const serial = device.id.slice(device.id.indexOf(':') + 1);
  if (device.platform !== 'android') return serial;
  const major = await expoMajor(root);
  if (major !== undefined && major >= 58) return serial;
  return (await expoAndroidName(serial, run)) ?? serial;
}
