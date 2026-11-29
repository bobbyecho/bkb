import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCommand } from '../packages/agent/src/app-build';
import { expoScheme, installedVariant, launchScheme } from '../packages/agent/src/app-launch';
import { expoDeviceArgument, installedExpoMajor } from '../packages/agent/src/expo-device';
import { releasePairingPort, setPairingApp } from '../packages/agent/src/pairing-file';
import { CONFIG_SCHEMA_URL } from '../packages/protocol/src/bkb-config';
import type { Device, Project } from '../packages/protocol/src/models';

const emulator: Device = {
  id: 'android:emulator-5554',
  name: 'Pixel 9 Pro',
  platform: 'android',
  kind: 'emulator',
  status: 'connected',
};
const phone: Device = { ...emulator, id: 'android:R5CT1234', kind: 'physical' };

// adb answers for the two lookups Expo's own device names come from.
function adb(calls: string[][] = []): (command: string, args: string[]) => Promise<string> {
  return (_command, args) => {
    calls.push(args);
    if (args.includes('avd')) return Promise.resolve('pixel_9_pro_android_16\nOK\n');
    if (args[0] === 'devices')
      return Promise.resolve(
        'List of devices attached\nR5CT1234 device usb:1-1 product:x model:SM_S918B device:y\n',
      );
    return Promise.resolve('');
  };
}

describe('the device argument for expo run:android', () => {
  it('uses the AVD name or adb model before Expo SDK 58', async () => {
    const before58 = (): Promise<number> => Promise.resolve(57);
    expect(await expoDeviceArgument('/app', emulator, adb(), before58)).toBe(
      'pixel_9_pro_android_16',
    );
    expect(await expoDeviceArgument('/app', phone, adb(), before58)).toBe('SM_S918B');
  });

  it('uses the serial from Expo SDK 58, and when no name is found', async () => {
    const calls: string[][] = [];
    expect(await expoDeviceArgument('/app', emulator, adb(calls), () => Promise.resolve(58))).toBe(
      'emulator-5554',
    );
    expect(calls).toEqual([]);
    const silent = (): Promise<string> => Promise.resolve('');
    expect(await expoDeviceArgument('/app', emulator, silent, () => Promise.resolve(57))).toBe(
      'emulator-5554',
    );
  });

  it('reads the installed Expo major version', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bkb-expo-'));
    expect(await installedExpoMajor(root)).toBeUndefined();
    await mkdir(join(root, 'node_modules/expo'), { recursive: true });
    await writeFile(join(root, 'node_modules/expo/package.json'), '{"version":"57.0.14"}');
    expect(await installedExpoMajor(root)).toBe(57);
  });

  it('passes the argument to expo run', () => {
    const project = { root: '/app', framework: 'expo' } as Project;
    expect(buildCommand(project, emulator, 8081, () => true, 'pixel_9_pro').args).toEqual([
      '/app/node_modules/expo/bin/cli',
      'run:android',
      '--device',
      'pixel_9_pro',
      '--no-bundler',
    ]);
  });
});

describe('application ID build variants', () => {
  const packages = (list: string) => (): Promise<string> => Promise.resolve(list);

  it('finds the one installed variant of the saved ID', async () => {
    const run = packages(
      'package:com.sicepat.operations.staging\npackage:com.sicepat.operationsx\n',
    );
    expect(await installedVariant(emulator, 'com.sicepat.operations', run)).toBe(
      'com.sicepat.operations.staging',
    );
  });

  it('does not choose between several variants or guess on iOS', async () => {
    const run = packages('package:com.app.staging\npackage:com.app.debug\n');
    expect(await installedVariant(emulator, 'com.app', run)).toBeUndefined();
    const simulator: Device = { ...emulator, id: 'ios:UDID', platform: 'ios', kind: 'simulator' };
    expect(await installedVariant(simulator, 'com.app', packages('package:com.app.x'))).toBe(
      undefined,
    );
  });

  it('saves the installed ID as the platform ID and keeps the other fields', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bkb-variant-'));
    const file = {
      projectId: 'project-id',
      name: 'My name',
      android: { id: 'com.app', variant: 'debug' },
      ios: { id: 'com.app', configuration: 'Debug' },
      token: 'token-value-long-enough',
      metro: { port: 8082 },
    };
    await writeFile(join(root, 'bkb.config.json'), JSON.stringify(file));
    const project = { id: 'project-id', workspaceId: 'w', root } as Project;
    const patch = { android: { id: 'com.app.staging' } };
    const state = await setPairingApp(project, patch);
    expect(state.android?.id).toBe('com.app.staging');
    expect(JSON.parse(await readFile(join(root, 'bkb.config.json'), 'utf8'))).toEqual({
      $schema: CONFIG_SCHEMA_URL,
      version: 2,
      ...file,
      android: { id: 'com.app.staging', variant: 'debug' },
    });
    const foreign = { ...project, id: 'other' };
    const other = await setPairingApp(foreign, patch);
    expect(other.status).toBe('foreign');
  });
});

describe('how Connect opens an Expo app', () => {
  const dumpsys = (text: string) => (): Promise<string> => Promise.resolve(text);
  const devClient =
    '  Schemes:\n      expo-dev-launcher:\n          Scheme: "expo-dev-launcher"\n' +
    '      exp+expo-058:\n          Scheme: "bkb-expo58"\n          Scheme: "exp+expo-058"\n';
  const expoProject = { root: '/missing', framework: 'expo' } as Project;

  it('uses the exp+ scheme the installed Android app registers', async () => {
    expect(await launchScheme(expoProject, emulator, 'dev.bkb.expo58', dumpsys(devClient))).toBe(
      'exp+expo-058',
    );
  });

  it('opens a bare Expo build and a React Native CLI app through the debug host', async () => {
    const bare = '  Schemes:\n      sicepat:\n          Scheme: "sicepat"\n';
    expect(await launchScheme(expoProject, emulator, 'com.app', dumpsys(bare))).toBeUndefined();
    const rnCli = { ...expoProject, framework: 'react-native' } as Project;
    expect(await launchScheme(rnCli, emulator, 'com.app', dumpsys(devClient))).toBeUndefined();
  });

  it('reads the iOS scheme from app.json only when expo-dev-client is installed', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bkb-scheme-'));
    await writeFile(join(root, 'app.json'), JSON.stringify({ expo: { slug: 'orders' } }));
    const project = { root, framework: 'expo' } as Project;
    expect(await expoScheme(project)).toBeUndefined();
    await mkdir(join(root, 'node_modules/expo-dev-client'), { recursive: true });
    await writeFile(join(root, 'node_modules/expo-dev-client/package.json'), '{}');
    expect(await expoScheme(project)).toBe('exp+orders');
  });
});

describe('forgetting a reserved Metro port', () => {
  it('drops metro.port and keeps the other fields', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bkb-release-'));
    const file = { projectId: 'p', token: 't', app: { id: 'com.app' }, metro: { port: 8083 } };
    await writeFile(join(root, 'bkb.config.json'), JSON.stringify(file));
    const state = await releasePairingPort({ id: 'p', workspaceId: 'w', root } as Project);
    expect(state.metroPort).toBeUndefined();
    expect(JSON.parse(await readFile(join(root, 'bkb.config.json'), 'utf8'))).toEqual({
      projectId: 'p',
      token: 't',
      app: { id: 'com.app' },
    });
  });
});
