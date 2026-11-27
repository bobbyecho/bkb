import { describe, expect, it } from 'vitest';
import { nativePreparation } from '../packages/agent/src/app-rebuild';
import type { Device, Project } from '../packages/protocol/src/models';

const android: Device = {
  id: 'android:emulator-5554',
  name: 'Pixel',
  platform: 'android',
  kind: 'emulator',
  status: 'connected',
};
const ios: Device = {
  id: 'ios:4F1C-UDID',
  name: 'iPhone 16',
  platform: 'ios',
  kind: 'simulator',
  status: 'connected',
};

function project(framework: Project['framework']): Project {
  return {
    id: 'p',
    workspaceId: 'w',
    name: 'orders',
    root: '/app',
    framework,
    reactNativeVersion: '0.76.0',
    token: 't',
    metroEndpoints: [],
  };
}

const everything = (): boolean => true;

describe('native preparation for Rebuild app', () => {
  it('regenerates an ignored Expo native folder for the device platform only', () => {
    const [step] = nativePreparation(
      project('expo'),
      android,
      { exists: true, ignored: true },
      everything,
    );
    expect(step?.args).toEqual([
      '/app/node_modules/expo/bin/cli',
      'prebuild',
      '--platform',
      'android',
      '--clean',
      '--no-install',
    ]);
  });

  it('never cleans a native folder that is committed or whose Git state is unknown', () => {
    for (const ignored of [false, undefined])
      expect(
        nativePreparation(project('expo'), android, { exists: true, ignored }, everything),
      ).toEqual([]);
  });

  it('leaves a missing native folder to the Expo build, which generates it', () => {
    expect(
      nativePreparation(
        project('expo'),
        android,
        { exists: false, ignored: undefined },
        everything,
      ),
    ).toEqual([]);
  });

  it('installs pods for bare iOS projects and does nothing extra on Android', () => {
    const folder = { exists: true, ignored: false };
    for (const framework of ['react-native', 'expo'] as const) {
      expect(nativePreparation(project(framework), ios, folder, everything)).toEqual([
        { file: 'pod', args: ['install'], cwd: '/app/ios', label: 'pod install' },
      ]);
      expect(nativePreparation(project(framework), android, folder, everything)).toEqual([]);
    }
  });

  it('skips pod install without a Podfile', () => {
    const folder = { exists: true, ignored: false };
    expect(nativePreparation(project('react-native'), ios, folder, () => false)).toEqual([]);
  });
});
