import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PREFLIGHT_APPROVAL_MESSAGE, withFileSettings } from '../packages/agent/src/file-settings';
import type { PairingFileState, Project } from '../packages/protocol/src/models';

async function project(): Promise<Project> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-settings-'));
  await mkdir(join(root, 'android/app'), { recursive: true });
  await mkdir(join(root, 'ios/Nexa.xcodeproj'), { recursive: true });
  await writeFile(join(root, 'android/app/build.gradle'), 'applicationId "systems.bukan.nexa"');
  return {
    id: 'p',
    workspaceId: 'w',
    name: 'Nexa',
    root,
    framework: 'expo',
    reactNativeVersion: '0.76.0',
    token: 't',
    metroEndpoints: [],
  };
}

const file = (extra: Partial<PairingFileState>): PairingFileState => ({
  workspaceId: 'w',
  status: 'current',
  ...extra,
});

describe('the project as an action sees it', () => {
  it('passes only what differs from the build tools’ defaults', async () => {
    const seen = await withFileSettings(
      await project(),
      file({
        android: { id: 'systems.bukan.nexa.staging', variant: 'stagingDebug' },
        ios: { id: 'systems.bukan.nexa', scheme: 'Nexa', configuration: 'Staging' },
        env: { APP_VARIANT: 'staging' },
      }),
    );
    expect(seen.build).toEqual({
      androidVariant: 'stagingDebug',
      appId: 'systems.bukan.nexa.staging',
      iosConfiguration: 'Staging',
      env: { APP_VARIANT: 'staging' },
    });
  });

  it('passes nothing for the defaults', async () => {
    const seen = await withFileSettings(
      await project(),
      file({
        android: { id: 'systems.bukan.nexa', variant: 'debug' },
        ios: { id: 'systems.bukan.nexa', scheme: 'Nexa', configuration: 'Debug' },
      }),
    );
    expect(seen.build).toEqual({});
  });

  it('stops on preflight commands the owner has not approved, and passes approved ones', async () => {
    const steps = ['pnpm env:staging'];
    await expect(
      withFileSettings(await project(), file({ preflight: steps, approval: 'pending' })),
    ).rejects.toThrow(PREFLIGHT_APPROVAL_MESSAGE);
    await expect(withFileSettings(await project(), file({ preflight: steps }))).rejects.toThrow(
      PREFLIGHT_APPROVAL_MESSAGE,
    );
    const seen = await withFileSettings(
      await project(),
      file({ preflight: steps, approval: 'approved' }),
    );
    expect(seen.preflight).toEqual(steps);
  });

  it('stops with one line on a file that is not valid', async () => {
    const problem = 'bkb.config.json is invalid · line 3: Unexpected token }';
    await expect(
      withFileSettings(await project(), file({ status: 'invalid', problem })),
    ).rejects.toThrow(problem);
  });

  it('goes by the approved copy after a change was rejected', async () => {
    const approved = { projectId: 'p', android: { id: 'systems.bukan.nexa', variant: 'staging' } };
    const held = {
      ...(await project()),
      configApproval: { hash: 'h', config: JSON.stringify(approved) },
    };
    const rejected = file({
      approval: 'rejected',
      android: { id: 'systems.bukan.nexa', variant: 'release' },
      preflight: ['rm -rf x'],
    });
    const seen = await withFileSettings(held, rejected);
    expect(seen.build?.androidVariant).toBe('staging');
    expect(seen.preflight).toBeUndefined();
  });

  it('skips the preflight when a change was rejected and no copy was ever approved', async () => {
    const seen = await withFileSettings(
      await project(),
      file({ approval: 'rejected', preflight: ['rm -rf x'] }),
    );
    expect(seen.preflight).toBeUndefined();
  });
});
