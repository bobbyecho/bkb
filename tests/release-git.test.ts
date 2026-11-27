import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { gitPort } from '../scripts/release/ports.mjs';
import { runRelease } from '../scripts/release/run.mjs';
import { loadState } from '../scripts/release/state.mjs';

// The release against real git: a bare repository stands in for GitHub, so the commits, tags,
// pushes and rollbacks that the other tests fake are done for real.

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()?.();
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

async function repositories() {
  const base = await mkdtemp(join(tmpdir(), 'bkb-release-git-'));
  cleanup.push(() => rm(base, { recursive: true, force: true }));
  const origin = join(base, 'origin.git');
  const work = join(base, 'work');
  await mkdir(work);
  git(base, 'init', '--bare', '--initial-branch=main', origin);
  git(work, 'init', '--initial-branch=main');
  git(work, 'config', 'user.name', 'Test');
  git(work, 'config', 'user.email', 'test@example.com');
  git(work, 'remote', 'add', 'origin', origin);
  await writeFile(join(work, 'package.json'), '{"version":"0.1.0"}\n');
  git(work, 'add', '.');
  git(work, 'commit', '-m', 'feat: first');
  git(work, 'push', '-u', 'origin', 'main');
  return { origin, work };
}

describe('the git behind the release', () => {
  it('reads the state of a repository', async () => {
    const { origin, work } = await repositories();
    const port = gitPort(work);
    expect(port.branch()).toBe('main');
    expect(port.status()).toBe('');
    expect(port.remoteUrl()).toBe(origin);
    expect(port.fetchRemoteMain()).toBe(port.head());
    expect(port.hasTag('v1.0.0')).toBe(false);
    await writeFile(join(work, 'x.txt'), 'x');
    expect(port.status()).toContain('x.txt');
  });

  it('commits, tags and pushes the commit and the tag', async () => {
    const { origin, work } = await repositories();
    const port = gitPort(work);
    const start = port.head();
    await writeFile(join(work, 'CHANGELOG.md'), '# Changelog\n');
    port.commit(['CHANGELOG.md'], 'chore(release): v1.0.0');
    port.tag('v1.0.0', 'BKB 1.0.0');
    expect(port.subject(port.head())).toBe('chore(release): v1.0.0');
    expect(port.parent(port.head())).toBe(start);
    port.push('v1.0.0');
    expect(git(origin, 'rev-parse', 'main')).toBe(port.head());
    expect(git(origin, 'tag', '--list')).toBe('v1.0.0');
    expect(git(origin, 'cat-file', '-t', 'v1.0.0')).toBe('tag');
    expect(port.isAncestor(start, port.head())).toBe(true);
    expect(port.isAncestor(port.head(), start)).toBe(false);
  });

  it('undoes a release commit and its tag, restoring the files', async () => {
    const { work } = await repositories();
    const port = gitPort(work);
    const start = port.head();
    await writeFile(join(work, 'package.json'), '{"version":"1.0.0"}\n');
    port.commit(['package.json'], 'chore(release): v1.0.0');
    port.tag('v1.0.0', 'BKB 1.0.0');
    port.reset(start);
    port.deleteTag('v1.0.0');
    expect(port.head()).toBe(start);
    expect(port.hasTag('v1.0.0')).toBe(false);
    expect(await readFile(join(work, 'package.json'), 'utf8')).toBe('{"version":"0.1.0"}\n');
    expect(port.status()).toBe('');
  });

  it('knows a remote that has no main yet', async () => {
    const base = await mkdtemp(join(tmpdir(), 'bkb-release-git-'));
    cleanup.push(() => rm(base, { recursive: true, force: true }));
    git(base, 'init', '--bare', '--initial-branch=main', join(base, 'o.git'));
    git(base, 'init', '--initial-branch=main', join(base, 'w'));
    git(join(base, 'w'), 'remote', 'add', 'origin', join(base, 'o.git'));
    expect(gitPort(join(base, 'w')).fetchRemoteMain()).toBeUndefined();
  });
});

describe('a release against real git', () => {
  async function release(dryRun: boolean) {
    const { origin, work } = await repositories();
    const real = gitPort(work);
    const start = real.head();
    const calls: string[] = [];
    await runRelease({
      root: work,
      repository: 'bobbyecho/bkb',
      options: {
        dryRun,
        unsigned: false,
        unnotarized: false,
        resume: false,
        discard: false,
        skipChecks: true,
      },
      say: () => undefined,
      ask: () => Promise.resolve('1.0.0'),
      directory: () => join(work, '.bkb-local/release/1.0.0'),
      ports: {
        // The URL is the only thing faked: everything else is the real git.
        git: { ...real, remoteUrl: () => 'https://github.com/bobbyecho/bkb.git' },
        gh: {
          authenticated: () => true,
          release: () => Promise.resolve(undefined),
          createDraft: (options: { tag: string }) =>
            Promise.resolve(void calls.push(`draft ${options.tag}`)),
          upload: () => Promise.resolve(),
          publish: (tag: string) => Promise.resolve(void calls.push(`publish ${tag}`)),
        },
        npm: {
          whoami: () => 'me',
          isPublished: () => Promise.resolve(false),
          publish: (tarball: string, options: { dryRun: boolean }) =>
            Promise.resolve(
              void calls.push(`npm${options.dryRun ? ' dry-run' : ''} ${tarball.split('/').pop()}`),
            ),
        },
        local: {
          runChecks: () => undefined,
          plan: () =>
            Promise.resolve({ version: '1.0.0', tag: 'v1.0.0', notes: 'Notes', prerelease: false }),
          editNotes: (notes: string) => Promise.resolve(notes),
          async prepare() {
            await writeFile(join(work, 'package.json'), '{"version":"1.0.0"}\n');
            await writeFile(join(work, 'CHANGELOG.md'), '# Changelog\n');
            return ['package.json', 'CHANGELOG.md'];
          },
          buildArtifacts: () => Promise.resolve({ files: ['/o/a.dmg'], directory: '/o' }),
          writeNotes: () => Promise.resolve('/o/NOTES.md'),
        },
      },
    });
    return { origin, work, real, start, calls };
  }

  it('pushes the release commit and tag to origin', async () => {
    const { origin, real, start, calls } = await release(false);
    expect(real.head()).not.toBe(start);
    expect(git(origin, 'rev-parse', 'main')).toBe(real.head());
    expect(git(origin, 'tag', '--list')).toBe('v1.0.0');
    expect(git(origin, 'log', '-1', '--format=%s', 'main')).toBe('chore(release): v1.0.0');
    expect(calls[0]).toBe('draft v1.0.0');
    expect(calls.at(-1)).toBe('publish v1.0.0');
  });

  it('leaves the repository exactly as it was after a dry run', async () => {
    const { origin, work, real, start, calls } = await release(true);
    expect(real.head()).toBe(start);
    expect(real.hasTag('v1.0.0')).toBe(false);
    expect(real.status()).toBe('');
    expect(git(origin, 'rev-parse', 'main')).toBe(start);
    expect(git(origin, 'tag', '--list')).toBe('');
    expect(calls.every((call) => call.startsWith('npm dry-run'))).toBe(true);
    expect(await loadState(work)).toBeUndefined();
    expect(await readFile(join(work, 'package.json'), 'utf8')).toBe('{"version":"0.1.0"}\n');
  });
});
