import { describe, expect, it } from 'vitest';
import { buildCommand, buildEnvironment } from '../packages/agent/src/app-build';
import type { Device, Project } from '../packages/protocol/src/models';

const emulator: Device = {
  id: 'android:emulator-5554',
  name: 'Pixel',
  platform: 'android',
  kind: 'emulator',
  status: 'connected',
};
const simulator: Device = {
  id: 'ios:4F1C-UDID',
  name: 'iPhone 16',
  platform: 'ios',
  kind: 'simulator',
  status: 'connected',
};

function project(root: string, framework: Project['framework']): Project {
  return {
    id: 'p',
    workspaceId: 'w',
    name: 'orders',
    root,
    framework,
    reactNativeVersion: '0.70.0',
    token: 't',
    metroEndpoints: [],
  };
}

describe('app build', () => {
  it('installs the Android debug build on one device through the Gradle wrapper', () => {
    expect(buildCommand(project('/app', 'react-native'), emulator, 8082, () => true)).toEqual({
      file: '/app/android/gradlew',
      args: ['installDebug', '-PreactNativeDevServerPort=8082'],
      cwd: '/app/android',
      serial: 'emulator-5554',
    });
  });

  it('runs run-ios for Simulators without a second bundler', () => {
    expect(buildCommand(project('/app', 'react-native'), simulator, 8081, () => true)).toEqual({
      file: 'node',
      args: [
        '/app/node_modules/react-native/cli.js',
        'run-ios',
        '--udid',
        '4F1C-UDID',
        '--port',
        '8081',
        '--no-packager',
      ],
      cwd: '/app',
    });
  });

  it('runs expo run for Expo projects', () => {
    expect(buildCommand(project('/app', 'expo'), simulator, 8081, () => true).args).toEqual([
      '/app/node_modules/expo/bin/cli',
      'run:ios',
      '--device',
      '4F1C-UDID',
      '--no-bundler',
    ]);
  });

  it('rejects physical iOS devices and missing dependencies', () => {
    const phone: Device = { ...simulator, kind: 'physical' };
    expect(() => buildCommand(project('/app', 'expo'), phone, 8081, () => true)).toThrow(
      'Physical iOS',
    );
    expect(() =>
      buildCommand(project('/app', 'react-native'), emulator, 8081, () => false),
    ).toThrow('gradlew');
  });

  it('fills ANDROID_HOME from adb and keeps a configured JDK', () => {
    const env = buildEnvironment(
      { PATH: '/usr/bin', JAVA_HOME: '/jdk17' },
      '/nvm/16/bin/node',
      '/sdk/platform-tools/adb',
      () => true,
    );
    expect(env).toMatchObject({ ANDROID_HOME: '/sdk', JAVA_HOME: '/jdk17' });
    expect(env.PATH).toBe('/nvm/16/bin:/usr/bin');
  });
});
