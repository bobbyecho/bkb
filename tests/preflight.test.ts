import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { PreflightService } from '../packages/agent/src/preflight';
import { resetUserEnvironment, userEnvironment } from '../packages/agent/src/shell-env';
import { SessionStore } from '../packages/agent/src/store';
import type { Project } from '../packages/protocol/src/models';

async function setup(preflight: string[], env: Record<string, string> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'bkb-preflight-'));
  const project: Project = {
    id: 'p',
    workspaceId: 'w',
    name: 'cashier',
    root,
    framework: 'react-native',
    reactNativeVersion: '0.76.0',
    token: 't',
    metroEndpoints: [],
    build: { env },
    preflight,
  };
  return { root, project, service: new PreflightService(new SessionStore()) };
}

// A login shell that prints one variable the way the user's `.zshrc` would set it, so these
// tests never start the real one.
async function primeShellEnvironment(): Promise<void> {
  const shell = join(await mkdtemp(join(tmpdir(), 'bkb-shell-')), 'shell');
  await writeFile(
    shell,
    `#!/bin/sh\nprintf '__BKB_ENV_START__{"GITHUB_TOKEN":"from-zshrc"}__BKB_ENV_END__'\n`,
  );
  await chmod(shell, 0o755);
  resetUserEnvironment();
  await userEnvironment({ shell });
}

describe('preflight', () => {
  beforeEach(primeShellEnvironment);

  it('sees the variables of the user’s shell, such as a token from .zshrc', async () => {
    const { root, project, service } = await setup(['echo "$GITHUB_TOKEN" > token.txt']);
    await service.run(project, 8081);
    expect((await readFile(join(root, 'token.txt'), 'utf8')).trim()).toBe('from-zshrc');
  });

  it('runs the steps once per session, again after invalidate', async () => {
    const { root, project, service } = await setup(['echo run >> log.txt']);
    await service.ensure(project, 8081);
    await service.ensure(project, 8081);
    service.invalidate('w');
    await service.ensure(project, 8081);
    expect((await readFile(join(root, 'log.txt'), 'utf8')).trim().split('\n')).toHaveLength(2);
  });

  it('gives the steps the project environment and the Metro port', async () => {
    const { root, project, service } = await setup(
      ['echo "$APP_VARIANT $BKB_METRO_PORT" > out.txt'],
      { APP_VARIANT: 'staging' },
    );
    await service.run(project, 8090);
    expect((await readFile(join(root, 'out.txt'), 'utf8')).trim()).toBe('staging 8090');
  });

  it('stops at the failing step, names it, and runs again next time', async () => {
    const { root, project, service } = await setup(['exit 3', 'echo late > late.txt']);
    await expect(service.ensure(project, 8081)).rejects.toThrow('"exit 3" exited with code 3');
    await expect(readFile(join(root, 'late.txt'), 'utf8')).rejects.toThrow();
    await expect(service.ensure(project, 8081)).rejects.toThrow('code 3');
  });
});
