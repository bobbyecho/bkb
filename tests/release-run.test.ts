import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { preflightProblems, repoSlug } from '../scripts/release/preflight.mjs';
import {
  PUBLISHED,
  checksumLines,
  ensureDraftRelease,
  npmTag,
  tarballName,
} from '../scripts/release/publish.mjs';
import { describeRelease, rollbackLocal, runRelease } from '../scripts/release/run.mjs';
import { loadState } from '../scripts/release/state.mjs';

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()?.();
});

interface World {
  calls: string[];
  git: {
    head: string;
    branch: string;
    status: string;
    remote: string;
    remoteMain?: string;
    tags: Set<string>;
    subjects: Map<string, string>;
    parents: Map<string, string>;
  };
  npmPublished: Set<string>;
  npmFailOn?: string | undefined;
  releases: Map<string, { draft: boolean }>;
  answers: string[];
  notesWritten?: string;
  plan: { version: string; tag: string; notes: string; prerelease: boolean };
}

function world(changes: Partial<World> = {}): World {
  return {
    calls: [],
    git: {
      head: 'aaa',
      branch: 'main',
      status: '',
      remote: 'https://github.com/bobbyecho/bkb.git',
      tags: new Set(),
      subjects: new Map(),
      parents: new Map(),
    },
    npmPublished: new Set(),
    releases: new Map(),
    answers: [],
    plan: { version: '1.0.0', tag: 'v1.0.0', notes: 'Notes', prerelease: false },
    ...changes,
  };
}

const logger = (w: World) => (call: string) => w.calls.push(call);

function fakeGit(w: World) {
  const log = logger(w);
  return {
    status: () => w.git.status,
    branch: () => w.git.branch,
    head: () => w.git.head,
    remoteUrl: () => w.git.remote,
    fetchRemoteMain: () => w.git.remoteMain,
    isAncestor: (a: string) => a === w.git.remoteMain && w.git.remoteMain === 'aaa',
    hasTag: (tag: string) => w.git.tags.has(tag),
    commit(_files: string[], message: string) {
      log(`commit ${message}`);
      w.git.parents.set('bbb', w.git.head);
      w.git.subjects.set('bbb', message);
      w.git.head = 'bbb';
    },
    tag(name: string) {
      log(`tag ${name}`);
      w.git.tags.add(name);
    },
    push: (tag: string) => log(`push ${tag}`),
    reset(sha: string) {
      log(`reset ${sha}`);
      w.git.head = sha;
    },
    deleteTag(tag: string) {
      log(`delete-tag ${tag}`);
      w.git.tags.delete(tag);
    },
    parent: (sha: string) => w.git.parents.get(sha) ?? '',
    subject: (sha: string) => w.git.subjects.get(sha) ?? '',
  };
}

function fakeGh(w: World, authenticated: boolean) {
  const log = logger(w);
  return {
    authenticated: () => authenticated,
    release: (tag: string) => Promise.resolve(w.releases.get(tag)),
    createDraft(options: { tag: string; prerelease: boolean; files: string[] }) {
      log(
        `gh create-draft ${options.tag}${options.prerelease ? ' prerelease' : ''} ${options.files.length} files`,
      );
      w.releases.set(options.tag, { draft: true });
      return Promise.resolve();
    },
    upload(tag: string, files: string[]) {
      log(`gh upload ${tag} ${files.length}`);
      return Promise.resolve();
    },
    publish(tag: string) {
      log(`gh publish ${tag}`);
      return Promise.resolve();
    },
  };
}

function fakeNpm(w: World, user: string | undefined) {
  const log = logger(w);
  return {
    whoami: () => user,
    isPublished: (name: string, version: string) =>
      Promise.resolve(w.npmPublished.has(`${name}@${version}`)),
    publish(tarball: string, options: { tag: string; dryRun: boolean }) {
      const name = tarball.split('/').pop() ?? '';
      if (w.npmFailOn === name) return Promise.reject(new Error('npm exploded'));
      log(`npm ${options.dryRun ? 'dry-run ' : ''}${name} ${options.tag}`);
      return Promise.resolve();
    },
  };
}

function fakeLocal(w: World) {
  const log = logger(w);
  return {
    runChecks: () => log('checks'),
    plan: () => Promise.resolve(w.plan),
    editNotes: (notes: string) => Promise.resolve(notes),
    prepare(input: { version: string }) {
      log(`prepare ${input.version}`);
      return Promise.resolve(['package.json', 'CHANGELOG.md']);
    },
    buildArtifacts(input: { unsigned: boolean }) {
      log(`artifacts${input.unsigned ? ' unsigned' : ''}`);
      return Promise.resolve({
        files: ['/o/a.dmg', '/o/b.dmg', '/o/SHA256SUMS.txt'],
        directory: '/o',
      });
    },
    writeNotes(_version: string, notes: string) {
      w.notesWritten = notes;
      return Promise.resolve('/o/NOTES.md');
    },
  };
}

function ports(w: World, loggedIn = { gh: true, npm: 'bobby' as string | undefined }) {
  return {
    git: fakeGit(w),
    gh: fakeGh(w, loggedIn.gh),
    npm: fakeNpm(w, loggedIn.npm),
    local: fakeLocal(w),
  };
}

const flags = {
  dryRun: false,
  unsigned: false,
  unnotarized: false,
  resume: false,
  discard: false,
  skipChecks: false,
};

async function release(
  w: World,
  options: Partial<typeof flags> = {},
  loggedIn?: Parameters<typeof ports>[1],
) {
  const root = await mkdtemp(join(tmpdir(), 'bkb-release-run-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  return {
    root,
    run: (again: Partial<typeof flags> = options) =>
      runRelease({
        root,
        ports: ports(w, loggedIn),
        repository: 'bobbyecho/bkb',
        options: { ...flags, ...again },
        say: () => undefined,
        ask: () => Promise.resolve(w.answers.shift() ?? ''),
        directory: () => '/o',
      }),
  };
}

describe('a release', () => {
  it('goes through every step in order, and only then reaches outside this Mac', async () => {
    const w = world({ answers: ['1.0.0'] });
    const { root, run } = await release(w);
    await run();
    expect(w.calls).toEqual([
      'checks',
      'prepare 1.0.0',
      'commit chore(release): v1.0.0',
      'tag v1.0.0',
      'artifacts',
      'push v1.0.0',
      'gh create-draft v1.0.0 3 files',
      ...PUBLISHED.map(({ name }) => `npm ${tarballName(name, '1.0.0')} latest`),
      'gh publish v1.0.0',
    ]);
    expect(await loadState(root)).toBeUndefined();
  });

  it('stops before the first outside step when the version is not typed back', async () => {
    const w = world({ answers: ['yes'] });
    const { root, run } = await release(w);
    await expect(run()).rejects.toThrow('Not confirmed');
    expect(w.calls.some((call) => /^(push|gh|npm)/.test(call))).toBe(false);
    expect((await loadState(root))?.done).toMatchObject({
      prepare: true,
      artifacts: true,
      push: false,
    });
  });

  it('resumes after a refusal without building again, and asks again', async () => {
    const w = world({ answers: ['no', '1.0.0'] });
    const { run } = await release(w);
    await expect(run()).rejects.toThrow('Not confirmed');
    w.calls.length = 0;
    await run({ resume: true });
    expect(w.calls).not.toContain('artifacts');
    expect(w.calls.filter((call) => call.startsWith('commit'))).toEqual([]);
    expect(w.calls).toContain('gh publish v1.0.0');
  });

  it('remembers the packages published before a failure and continues with the rest', async () => {
    const w = world({
      answers: ['1.0.0'],
      npmFailOn: tarballName('@bkbdev/plugin-zustand', '1.0.0'),
    });
    const { root, run } = await release(w);
    await expect(run()).rejects.toThrow('npm exploded');
    expect((await loadState(root))?.done.npm).toEqual(['@bkbdev/core', '@bkbdev/plugin-renders']);
    w.npmFailOn = undefined;
    w.calls.length = 0;
    await run({ resume: true });
    expect(w.calls.filter((call) => call.startsWith('npm'))).toEqual([
      'npm bkbdev-plugin-zustand-1.0.0.tgz latest',
      'npm bkbdev-plugin-react-query-1.0.0.tgz latest',
      'npm bkbdev-plugin-sqlite-1.0.0.tgz latest',
      'npm bkbdev-cli-1.0.0.tgz latest',
    ]);
    expect(w.calls).not.toContain('push v1.0.0');
    expect(w.calls).toContain('gh publish v1.0.0');
  });
});

describe('a release and npm', () => {
  it('skips a package npm already has', async () => {
    const w = world({ answers: ['1.0.0'], npmPublished: new Set(['@bkbdev/core@1.0.0']) });
    await (await release(w)).run();
    expect(w.calls.filter((call) => call.startsWith('npm'))).not.toContain(
      'npm bkbdev-core-1.0.0.tgz latest',
    );
    expect(w.calls.filter((call) => call.startsWith('npm'))).toHaveLength(PUBLISHED.length - 1);
  });

  it('publishes a pre-release under the next tag and marks it a pre-release on GitHub', async () => {
    const w = world({
      answers: ['1.1.0-beta.1'],
      plan: { version: '1.1.0-beta.1', tag: 'v1.1.0-beta.1', notes: 'N', prerelease: true },
    });
    await (await release(w)).run();
    expect(w.calls).toContain('gh create-draft v1.1.0-beta.1 prerelease 3 files');
    expect(w.calls).toContain('npm bkbdev-core-1.1.0-beta.1.tgz next');
  });
});

describe('a dry run', () => {
  it('builds and rehearses npm, then undoes the commit and tag, reaching nowhere', async () => {
    const w = world();
    const { root, run } = await release(w, { dryRun: true });
    await run();
    expect(w.calls.filter((call) => /^(push|gh)/.test(call))).toEqual([]);
    expect(w.calls.filter((call) => call.startsWith('npm'))).toEqual(
      PUBLISHED.map(({ name }) => `npm dry-run ${tarballName(name, '1.0.0')} latest`),
    );
    expect(w.calls.slice(-2)).toEqual(['reset aaa', 'delete-tag v1.0.0']);
    expect(w.git.head).toBe('aaa');
    expect(w.git.tags.size).toBe(0);
    expect(await loadState(root)).toBeUndefined();
  });

  it('publishes unsigned apps with how to open them when they are not notarized', async () => {
    const w = world({ answers: ['1.0.0'] });
    await (await release(w, { unnotarized: true })).run();
    expect(w.calls).toContain('artifacts unsigned');
    expect(w.calls).toContain('gh publish v1.0.0');
    expect(w.notesWritten).toContain('Opening BKB on macOS');
  });

  it('leaves the opening instructions out of a signed release', async () => {
    const w = world({ answers: ['1.0.0'] });
    await (await release(w)).run();
    expect(w.notesWritten).toBe('Notes');
  });

  it('is what an unsigned build always is', async () => {
    const w = world();
    await (await release(w, { unsigned: true })).run();
    expect(w.calls).toContain('artifacts unsigned');
    expect(w.calls.filter((call) => /^(push|gh)/.test(call))).toEqual([]);
  });
});

describe('a release in progress', () => {
  it('is not overwritten by a new one, and --resume needs one', async () => {
    const w = world({ answers: ['no'] });
    const { run } = await release(w);
    await expect(run()).rejects.toThrow('Not confirmed');
    await expect(run({})).rejects.toThrow('--resume');
    const fresh = await release(world());
    await expect(fresh.run({ resume: true })).rejects.toThrow('no release in progress');
  });

  it('is abandoned with --discard: the local commit and tag go, the state goes', async () => {
    const w = world({ answers: ['no'] });
    const { root, run } = await release(w);
    await expect(run()).rejects.toThrow('Not confirmed');
    await run({ discard: true });
    expect(w.git.head).toBe('aaa');
    expect(w.git.tags.size).toBe(0);
    expect(await loadState(root)).toBeUndefined();
  });

  it('cannot be discarded once it was pushed', async () => {
    const w = world({ answers: ['1.0.0'], npmFailOn: tarballName('@bkbdev/core', '1.0.0') });
    const { run } = await release(w);
    await expect(run()).rejects.toThrow('npm exploded');
    await expect(run({ discard: true })).rejects.toThrow('already pushed');
  });

  it('leaves a HEAD that is not the release commit alone', () => {
    const w = world();
    w.git.head = 'zzz';
    const state = { version: '1.0.0', tag: 'v1.0.0', startSha: 'aaa', done: { push: false } };
    rollbackLocal(ports(w).git, state as never);
    expect(w.git.head).toBe('zzz');
  });
});

describe('the checks before a release', () => {
  const base = () => {
    const w = world();
    return {
      git: ports(w).git,
      repository: 'bobbyecho/bkb',
      authenticated: { gh: true, npm: 'bobby' },
      resuming: false,
    };
  };

  it('finds nothing wrong with a clean main that matches origin', () => {
    expect(preflightProblems(base())).toEqual([]);
  });

  it('reports every problem at once', async () => {
    const w = world();
    w.git.status = ' M a.ts';
    w.git.branch = 'feature';
    w.git.remote = 'https://github.com/someone/else.git';
    w.git.remoteMain = 'ccc';
    const problems = preflightProblems({
      git: ports(w).git,
      repository: 'bobbyecho/bkb',
      authenticated: { gh: false, npm: undefined },
      resuming: false,
    });
    expect(problems).toHaveLength(6);
    expect(problems.join('\n')).toContain('--allow-unrelated-histories');
    await expect((await release(w)).run()).rejects.toThrow('The release cannot start');
  });

  it('allows a first push to a remote without main, and origin that is behind', () => {
    const w = world();
    expect(preflightProblems({ ...base(), git: ports(w).git })).toEqual([]);
    w.git.remoteMain = 'aaa';
    expect(preflightProblems({ ...base(), git: ports(w).git })).toEqual([]);
  });

  it('reads the owner and repository from the usual URLs', () => {
    for (const url of [
      'https://github.com/bobbyecho/bkb.git',
      'git@github.com:bobbyecho/bkb.git',
      'https://github.com/bobbyecho/bkb',
    ])
      expect(repoSlug(url)).toBe('bobbyecho/bkb');
    expect(repoSlug('https://example.com/x/y')).toBeUndefined();
  });
});

describe('publishing pieces', () => {
  it('names the tarballs and the npm tag', () => {
    expect(tarballName('@bkbdev/core', '1.0.0')).toBe('bkbdev-core-1.0.0.tgz');
    expect(tarballName('@bkbdev/plugin-react-query', '1.0.0')).toBe(
      'bkbdev-plugin-react-query-1.0.0.tgz',
    );
    expect(npmTag('1.0.0')).toBe('latest');
    expect(npmTag('1.0.0-rc.1')).toBe('next');
    expect(PUBLISHED[0]?.name).toBe('@bkbdev/core');
    expect(PUBLISHED.at(-1)?.name).toBe('@bkbdev/cli');
  });

  it('writes checksums in the format shasum reads', () => {
    expect(
      checksumLines([
        { name: 'a.dmg', hash: 'abc' },
        { name: 'b.tgz', hash: 'def' },
      ]),
    ).toBe('abc  a.dmg\ndef  b.tgz\n');
  });

  it('creates a draft, replaces the files of an existing draft and refuses a public release', async () => {
    const w = world();
    const gh = ports(w).gh;
    const input = {
      gh,
      tag: 'v1.0.0',
      version: '1.0.0',
      notesFile: '/n',
      prerelease: false,
      files: ['/a'],
    };
    await ensureDraftRelease(input);
    expect(w.calls).toEqual(['gh create-draft v1.0.0 1 files']);
    await ensureDraftRelease(input);
    expect(w.calls.at(-1)).toBe('gh upload v1.0.0 1');
    w.releases.set('v1.0.0', { draft: false });
    await expect(ensureDraftRelease(input)).rejects.toThrow('already public');
  });

  it('describes what it is about to do', () => {
    const text = describeRelease({
      state: {
        version: '1.0.0',
        tag: 'v1.0.0',
        prerelease: false,
        commitSha: 'abcdef123',
        files: ['/o/BKB-arm64.dmg'],
      },
      repository: 'bobbyecho/bkb',
    } as never);
    expect(text).toContain('v1.0.0  at abcdef1');
    expect(text).toContain('BKB-arm64.dmg');
    expect(text).toContain('push main and v1.0.0 to github.com/bobbyecho/bkb');
    expect(text).toContain('@bkbdev/core@1.0.0');
  });
});
