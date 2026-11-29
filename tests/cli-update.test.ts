import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runInit } from '../packages/cli/src/init';
import type { InitContext, LatestOutcome } from '../packages/cli/src/init/context';
import { runCli } from '../packages/cli/src/main';
import { runUpdate } from '../packages/cli/src/update';
import { compareVersions, declaredVersion } from '../packages/cli/src/versions';

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const step of cleanup.splice(0)) await step();
});

async function app(
  dependencies: Record<string, string>,
  installed: Record<string, string> = {},
  extra: Record<string, unknown> = {},
): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-update-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  const files: Record<string, string> = {
    'package.json': JSON.stringify({
      name: 'orders',
      ...extra,
      dependencies: { 'react-native': '0.70.15' },
      devDependencies: dependencies,
    }),
    'pnpm-lock.yaml': '',
  };
  for (const [name, version] of Object.entries(installed))
    files[`node_modules/${name}/package.json`] = JSON.stringify({ name, version });
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

const latest =
  (version: string): (() => Promise<LatestOutcome>) =>
  () =>
    Promise.resolve({ ok: true, version });

function context(root: string, changes: Partial<InitContext> = {}): InitContext {
  return {
    root,
    yes: true,
    dryRun: false,
    force: false,
    env: {},
    platform: 'darwin',
    home: root,
    confirm: () => Promise.resolve(true),
    install: () => Promise.resolve({ ok: true }),
    cliVersion: '1.1.0',
    latestVersion: latest('1.1.0'),
    ...changes,
  };
}

describe('version numbers', () => {
  it('orders releases and pre-releases', () => {
    expect(compareVersions('1.0.0', '1.1.0')).toBeLessThan(0);
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('1.1.0', '1.1.0')).toBe(0);
    expect(compareVersions('1.1.0-beta.1', '1.1.0')).toBeLessThan(0);
    expect(compareVersions('1.1.0-beta.2', '1.1.0-beta.10')).toBeLessThan(0);
    expect(compareVersions('latest', '1.1.0')).toBeUndefined();
  });

  it('reads the version a range names, and nothing from a link or a tag', () => {
    expect(declaredVersion('^1.0.0')).toBe('1.0.0');
    expect(declaredVersion('~1.2.3')).toBe('1.2.3');
    expect(declaredVersion('file:../.bkb-local/artifacts/bkbdev-core-1.1.0.tgz')).toBeUndefined();
    expect(declaredVersion('workspace:*')).toBeUndefined();
    expect(declaredVersion('latest')).toBeUndefined();
    expect(declaredVersion('>=1.0.0 <2')).toBeUndefined();
  });
});

const outdated = { '@bkbdev/core': '^1.0.0', '@bkbdev/plugin-zustand': '^1.0.0' };
const installed = { '@bkbdev/core': '1.0.0', '@bkbdev/plugin-zustand': '1.0.0' };

describe('bkb update', () => {
  it('updates the core and every plugin together, in one command', async () => {
    const root = await app(outdated, installed);
    const install = vi.fn(() => Promise.resolve({ ok: true }));
    const result = await runUpdate(context(root, { install }));
    expect(install).toHaveBeenCalledTimes(1);
    expect(install).toHaveBeenCalledWith(
      'pnpm',
      ['@bkbdev/core@1.1.0', '@bkbdev/plugin-zustand@1.1.0'],
      true,
    );
    expect(result.ok).toBe(true);
    expect(result.update).toEqual({ installed: '1.0.0', latest: '1.1.0', updateAvailable: true });
    expect(result.changedFiles).toEqual(['package.json']);
    expect(result.restart).toMatch(/reset-cache/);
  });

  it('only reports with --check, and plans with --dry-run', async () => {
    const root = await app(outdated, installed);
    const install = vi.fn(() => Promise.resolve({ ok: true }));
    const check = await runUpdate(context(root, { install, check: true }));
    expect(check.steps[0]?.status).toBe('warning');
    expect(check.steps[0]?.instructions?.[0]).toBe(
      'Run: pnpm add -D @bkbdev/core@1.1.0 @bkbdev/plugin-zustand@1.1.0',
    );
    const dry = await runUpdate(context(root, { install, dryRun: true }));
    expect(dry.steps[0]?.status).toBe('planned');
    expect(install).not.toHaveBeenCalled();
    expect(dry.changedFiles).toEqual([]);
  });

  it('prints the command when the answer is no, and says why when the install fails', async () => {
    const root = await app(outdated, installed);
    const declined = await runUpdate(context(root, { confirm: () => Promise.resolve(false) }));
    expect(declined.steps[0]?.status).toBe('manual');
    const failed = await runUpdate(
      context(root, { install: () => Promise.resolve({ ok: false, detail: 'exit code 1' }) }),
    );
    expect(failed.ok).toBe(false);
    expect(failed.steps[0]?.message).toContain('exit code 1');
  });

  it('says so when the app is up to date, and keeps a plugin that is already newer', async () => {
    const root = await app(outdated, {
      ...installed,
      '@bkbdev/core': '1.1.0',
      '@bkbdev/plugin-zustand': '1.1.0',
    });
    const result = await runUpdate(context(root));
    expect(result.steps[0]?.status).toBe('unchanged');
    expect(result.update?.updateAvailable).toBe(false);
    expect(result.restart).toBe('');
  });

  it('reads the range when nothing is installed yet, and warns when it names no version', async () => {
    const byRange = await runUpdate(context(await app(outdated)));
    expect(byRange.update?.updateAvailable).toBe(true);
    const linked = await app({ '@bkbdev/core': 'file:../core.tgz' });
    const result = await runUpdate(context(linked));
    expect(result.steps[0]?.status).toBe('warning');
    expect(result.update?.updateAvailable).toBe(false);
  });
});

describe('bkb update, other cases', () => {
  it('keeps a package under dependencies where it is', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bkb-update-'));
    cleanup.push(() => rm(root, { recursive: true, force: true }));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'a',
        dependencies: { 'react-native': '0.70.15', '@bkbdev/core': '1.0.0' },
      }),
    );
    const install = vi.fn(() => Promise.resolve({ ok: true }));
    await runUpdate(context(root, { install }));
    expect(install).toHaveBeenCalledWith('npm', ['@bkbdev/core@1.1.0'], false);
  });

  it('fails clearly when the registry cannot be reached or the core is not installed', async () => {
    const root = await app(outdated, installed);
    const offline = await runUpdate(
      context(root, { latestVersion: () => Promise.resolve({ ok: false, detail: 'ENOTFOUND' }) }),
    );
    expect(offline.ok).toBe(false);
    expect(offline.steps[0]?.message).toContain('ENOTFOUND');
    await expect(runUpdate(context(await app({})))).rejects.toThrow(/init/);
  });

  it('tells a CLI that is older than the latest to fetch the newest next time', async () => {
    const root = await app(outdated, {
      '@bkbdev/core': '1.2.0',
      '@bkbdev/plugin-zustand': '1.2.0',
    });
    const result = await runUpdate(
      context(root, { cliVersion: '1.1.0', latestVersion: latest('1.2.0') }),
    );
    expect(result.steps.find((step) => step.step === 'cli')?.instructions?.[0]).toContain(
      '@latest',
    );
  });

  it('is a command of its own, and says to run init when the core is missing', async () => {
    const root = await app({});
    let output = '';
    const code = await runCli(['update', root, '--check', '--json'], {
      cwd: root,
      env: {},
      platform: 'darwin',
      version: '1.1.0',
      stdout: (text) => (output += text),
      stderr: () => undefined,
    });
    expect(code).toBe(1);
    const reply = JSON.parse(output) as { ok: boolean; error: string };
    expect(reply.ok).toBe(false);
    expect(reply.error).toMatch(/init/);
  });
});

describe('bkb init with an older @bkbdev/core installed', () => {
  async function initOver(version: string, changes: Partial<InitContext> = {}) {
    const root = await app({ '@bkbdev/core': `^${version}` }, { '@bkbdev/core': version });
    return runInit(context(root, changes));
  }

  it('offers to bring the packages up to the version of the CLI', async () => {
    const install = vi.fn(() => Promise.resolve({ ok: true }));
    const result = await initOver('1.0.0', { install });
    const step = result.steps.find((item) => item.step === 'install');
    expect(step?.status).toBe('done');
    expect(install).toHaveBeenCalledWith('pnpm', ['@bkbdev/core@1.1.0'], true);
  });

  it('prints the command instead when the answer is no, and leaves a current core alone', async () => {
    const declined = await initOver('1.0.0', { confirm: () => Promise.resolve(false) });
    expect(declined.steps.find((item) => item.step === 'install')?.status).toBe('manual');
    const current = await initOver('1.1.0');
    expect(current.steps.find((item) => item.step === 'install')?.status).toBe('unchanged');
  });
});
