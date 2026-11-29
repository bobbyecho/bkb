import { describe, expect, it } from 'vitest';
import { buildCommand, missingBuildId, missingBuildMessage } from '../packages/agent/src/app-build';
import { draftOf, parseDraft } from '../apps/desktop/src/renderer/build-settings-form';
import type { Device, PairingFileState, Project } from '../packages/protocol/src/models';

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

function project(framework: Project['framework'], build: Project['build']): Project {
  return {
    id: 'p',
    workspaceId: 'w',
    name: 'nexa',
    root: '/app',
    framework,
    reactNativeVersion: '0.76.0',
    token: 't',
    metroEndpoints: [],
    build,
  };
}

describe('build variant', () => {
  it('passes the Gradle variant and application ID to expo run:android', () => {
    const settings = { androidVariant: 'stagingDebug', appId: 'systems.bukan.nexa.staging' };
    const { args } = buildCommand(project('expo', settings), emulator, 8081, () => true);
    expect(args).toEqual([
      '/app/node_modules/expo/bin/cli',
      'run:android',
      '--device',
      'emulator-5554',
      '--no-bundler',
      '--variant',
      'stagingDebug',
      '--app-id',
      'systems.bukan.nexa.staging',
    ]);
  });

  it('passes the Xcode scheme and configuration to expo run:ios', () => {
    const settings = { iosScheme: 'NexaStaging', iosConfiguration: 'Debug' };
    const { args } = buildCommand(project('expo', settings), simulator, 8081, () => true);
    expect(args.slice(-4)).toEqual(['--scheme', 'NexaStaging', '--configuration', 'Debug']);
  });

  it('installs the named Gradle variant for React Native CLI projects', () => {
    const settings = { androidVariant: 'stagingDebug' };
    const { args } = buildCommand(project('react-native', settings), emulator, 8082, () => true);
    expect(args[0]).toBe('installStagingDebug');
  });

  it('keeps the default build without settings', () => {
    const { args } = buildCommand(project('expo', undefined), emulator, 8081, () => true);
    expect(args).not.toContain('--variant');
  });
});

describe('build settings form', () => {
  const file: PairingFileState = {
    workspaceId: 'w',
    status: 'current',
    name: 'Nexa',
    android: { id: 'systems.bukan.nexa.staging', variant: 'stagingDebug' },
    ios: { id: 'systems.bukan.nexa', scheme: 'Nexa', configuration: 'Debug' },
    env: { APP_VARIANT: 'staging' },
    preflight: ['pnpm env:staging'],
    metroPort: 8085,
    metroPortSource: 'bkb',
  };

  it('starts from the file and parses what the owner types back', () => {
    const draft = draftOf('folder', file);
    expect(draft).toMatchObject({
      name: 'Nexa',
      androidVariant: 'stagingDebug',
      env: 'APP_VARIANT=staging',
      preflight: 'pnpm env:staging',
      metroPort: '',
    });
    expect(parseDraft(draft)).toEqual({
      settings: {
        name: 'Nexa',
        android: { id: 'systems.bukan.nexa.staging', variant: 'stagingDebug' },
        ios: { id: 'systems.bukan.nexa', scheme: 'Nexa', configuration: 'Debug' },
        env: { APP_VARIANT: 'staging' },
        preflight: ['pnpm env:staging'],
      },
    });
  });

  it('sends a port or an address only when the owner types one', () => {
    const draft = draftOf('folder', file);
    expect(
      parseDraft({ ...draft, metroPort: '8090', endpoint: 'ws://10.0.0.2:8347' }),
    ).toMatchObject({
      settings: { metroPort: 8090, endpoint: 'ws://10.0.0.2:8347' },
    });
    expect(parseDraft({ ...draft, metroPort: '80' })).toHaveProperty('error');
  });

  it('rejects an environment line without a name and an invalid variant', () => {
    const draft = draftOf('folder', file);
    expect(parseDraft({ ...draft, env: '=x' })).toHaveProperty('error');
    expect(parseDraft({ ...draft, androidVariant: 'bad variant' })).toHaveProperty('error');
  });
});

describe('missing development build', () => {
  it('reads the application ID Expo could not find and points to Setup', () => {
    const line =
      'CommandError: No development build (systems.bukan.nexa) for this project is installed.';
    expect(missingBuildId(line)).toBe('systems.bukan.nexa');
    expect(missingBuildId('BUILD SUCCESSFUL in 17s')).toBeUndefined();
    expect(missingBuildMessage('systems.bukan.nexa')).toContain('Application ID');
  });
});
