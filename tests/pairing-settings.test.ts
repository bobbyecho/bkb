import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  hashSteps,
  readPairingState,
  savePairingSettings,
} from '../packages/agent/src/pairing-file';
import { PairingWatcher } from '../packages/agent/src/pairing-watch';
import type { Project } from '../packages/protocol/src/models';

async function project(file: object): Promise<Project> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-settings-'));
  await writeFile(join(root, 'bkb.config.json'), JSON.stringify(file));
  return {
    id: 'p',
    workspaceId: 'w',
    name: 'folder-name',
    root,
    framework: 'react-native',
    reactNativeVersion: '0.76.0',
    token: 'token-value-long-enough',
    metroEndpoints: [],
  };
}

const read = async (target: Project): Promise<Record<string, unknown>> =>
  JSON.parse(await readFile(join(target.root, 'bkb.config.json'), 'utf8')) as Record<
    string,
    unknown
  >;

const settings = {
  name: 'Nexa',
  android: { id: 'systems.bukan.nexa.staging', variant: 'stagingDebug' },
  ios: { scheme: 'Nexa', configuration: 'Staging' },
  env: { APP_VARIANT: 'staging' },
  preflight: ['pnpm env:staging'],
};

describe('saving what Setup edits', () => {
  it('writes the settings into the file and drops what BKB keeps itself', async () => {
    const target = await project({
      projectId: 'p',
      token: 'token-value-long-enough',
      app: { id: 'systems.bukan.nexa', name: 'Old' },
      metro: { port: 8082 },
    });
    const state = await savePairingSettings(target, settings);
    expect(await read(target)).toMatchObject({
      version: 2,
      projectId: 'p',
      name: 'Nexa',
      android: { id: 'systems.bukan.nexa.staging', variant: 'stagingDebug' },
      ios: { id: 'systems.bukan.nexa', scheme: 'Nexa', configuration: 'Staging' },
      env: { APP_VARIANT: 'staging' },
      preflight: ['pnpm env:staging'],
    });
    const written = await read(target);
    for (const key of ['token', 'metro', 'connection', 'app'])
      expect(written).not.toHaveProperty(key);
    expect(state).toMatchObject({ name: 'Nexa', status: 'current' });
  });

  it('writes a port and an address override only when given, and removes them when not', async () => {
    const target = await project({ projectId: 'p', android: { id: 'systems.bukan.nexa' } });
    await savePairingSettings(target, {
      ...settings,
      metroPort: 8090,
      endpoint: 'ws://10.0.0.2:8347',
    });
    expect(await read(target)).toMatchObject({
      metro: { port: 8090 },
      connection: { endpoint: 'ws://10.0.0.2:8347' },
    });
    const state = await savePairingSettings(target, settings);
    expect(await read(target)).not.toHaveProperty('metro');
    expect(state.metroPortSource).not.toBe('file');
  });

  it('leaves a file that belongs to another project alone', async () => {
    const target = await project({ projectId: 'someone-else' });
    const state = await savePairingSettings(target, settings);
    expect(state.status).toBe('foreign');
    expect(await read(target)).toEqual({ projectId: 'someone-else' });
  });
});

describe('approving the preflight commands', () => {
  const file = { projectId: 'p', android: { id: 'a.b.c' }, preflight: ['pnpm env:staging'] };

  it('is by the exact commands: a changed list is not approved', async () => {
    const target = await project(file);
    expect((await readPairingState(target)).preflightApproved).toBe(false);
    target.preflightApproval = hashSteps(['pnpm env:staging']);
    expect((await readPairingState(target)).preflightApproved).toBe(true);
    target.preflightApproval = hashSteps(['pnpm env:staging', 'rm -rf x']);
    expect((await readPairingState(target)).preflightApproved).toBe(false);
  });

  it('reports no commands for a file without any', async () => {
    const target = await project({ projectId: 'p', android: { id: 'a.b.c' } });
    expect(await readPairingState(target)).not.toHaveProperty('preflight');
  });
});

describe('watching the project file', () => {
  it('reports a change to bkb.config.json once, and nothing for other files', async () => {
    const target = await project({ projectId: 'p' });
    const changed = vi.fn();
    const watcher = new PairingWatcher(changed);
    watcher.watch(target);
    try {
      await writeFile(join(target.root, 'other.txt'), 'x');
      await writeFile(join(target.root, 'bkb.config.json'), '{"projectId":"p","name":"A"}');
      await writeFile(join(target.root, 'bkb.config.json'), '{"projectId":"p","name":"B"}');
      await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1), { timeout: 3000 });
      expect(changed).toHaveBeenCalledWith('w');
    } finally {
      watcher.close();
    }
  });
});
