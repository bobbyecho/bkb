import { spawnSync } from 'node:child_process';

// The real git, GitHub CLI and npm behind the release steps. Thin on purpose: every decision is
// made in run.mjs and tested there; these only run a command and report how it went.

/**
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd?: string, inherit?: boolean }} [options]
 */
function run(command, args, { cwd, inherit = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    ok: result.status === 0,
    out: (result.stdout ?? '').trim(),
    err: (result.stderr ?? '').trim(),
  };
}

/**
 * Runs a command that must succeed.
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd?: string, inherit?: boolean }} [options]
 */
export function must(command, args, options = {}) {
  const result = run(command, args, options);
  if (!result.ok)
    throw new Error(`${command} ${args.join(' ')} failed${result.err ? `:\n${result.err}` : '.'}`);
  return result.out;
}

/** @param {string} cwd */
export function gitPort(cwd) {
  /** @param {string[]} args */
  const git = (args) => must('git', args, { cwd });
  return {
    status: () => git(['status', '--porcelain']),
    branch: () => git(['branch', '--show-current']),
    head: () => git(['rev-parse', 'HEAD']),
    remoteUrl: () => git(['remote', 'get-url', 'origin']),
    fetchRemoteMain() {
      git(['fetch', '--quiet', 'origin']);
      const sha = run('git', ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main'], {
        cwd,
      });
      return sha.ok ? sha.out : undefined;
    },
    /** @param {string} ancestor @param {string} descendant */
    isAncestor: (ancestor, descendant) =>
      run('git', ['merge-base', '--is-ancestor', ancestor, descendant], { cwd }).ok,
    /** @param {string} tag */
    hasTag: (tag) =>
      run('git', ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`], { cwd }).ok,
    /** @param {string[]} files @param {string} message */
    commit(files, message) {
      git(['add', '--', ...files]);
      git(['commit', '--quiet', '-m', message]);
    },
    /** @param {string} name @param {string} message */
    tag: (name, message) => void git(['tag', '-a', name, '-m', message]),
    /** @param {string} tag */
    push(tag) {
      must('git', ['push', 'origin', 'main'], { cwd, inherit: true });
      must('git', ['push', 'origin', `refs/tags/${tag}`], { cwd, inherit: true });
    },
    /** @param {string} sha */
    reset: (sha) => void git(['reset', '--hard', sha]),
    /** @param {string} tag */
    deleteTag: (tag) => void git(['tag', '-d', tag]),
    /** @param {string} sha */
    parent: (sha) => git(['rev-parse', `${sha}^`]),
    /** @param {string} sha */
    subject: (sha) => git(['log', '-1', '--format=%s', sha]),
  };
}

/** @param {string} repository `owner/repo` */
export function ghPort(repository) {
  const repo = ['--repo', repository];
  return {
    authenticated: () => run('gh', ['auth', 'status']).ok,
    /** @param {string} tag */
    async release(tag) {
      const result = run('gh', ['release', 'view', tag, ...repo, '--json', 'isDraft']);
      if (result.ok) return { draft: JSON.parse(result.out).isDraft === true };
      if (/not found/i.test(result.err)) return undefined;
      throw new Error(`gh release view ${tag} failed: ${result.err}`);
    },
    /** @param {{ tag: string, title: string, notesFile: string, prerelease: boolean, files: string[] }} options */
    async createDraft({ tag, title, notesFile, prerelease, files }) {
      must(
        'gh',
        [
          'release',
          'create',
          tag,
          ...repo,
          '--draft',
          '--verify-tag',
          '--title',
          title,
          '--notes-file',
          notesFile,
          ...(prerelease ? ['--prerelease'] : []),
          ...files,
        ],
        { inherit: true },
      );
    },
    /** @param {string} tag @param {string[]} files */
    async upload(tag, files) {
      must('gh', ['release', 'upload', tag, ...repo, '--clobber', ...files], { inherit: true });
    },
    /** @param {string} tag */
    async publish(tag) {
      must('gh', ['release', 'edit', tag, ...repo, '--draft=false']);
    },
  };
}

export const npmPort = {
  whoami() {
    const result = run('npm', ['whoami']);
    return result.ok && result.out ? result.out : undefined;
  },
  /** @param {string} name @param {string} version */
  async isPublished(name, version) {
    const result = run('npm', ['view', `${name}@${version}`, 'version']);
    if (result.ok) return result.out === version;
    if (/E404|404 Not Found/.test(result.err)) return false;
    throw new Error(`npm view ${name}@${version} failed: ${result.err}`);
  },
  /** @param {string} tarball @param {{ tag: string, dryRun: boolean }} options */
  async publish(tarball, { tag, dryRun }) {
    // The terminal stays attached: with two-factor authentication npm asks for a one-time password.
    must(
      'npm',
      ['publish', tarball, '--access', 'public', '--tag', tag, ...(dryRun ? ['--dry-run'] : [])],
      { inherit: true },
    );
  },
};
