import { execFileSync } from 'node:child_process';
import { parseCommit } from './commits.mjs';
import { compareSemver, versionOfTag } from './semver.mjs';

// Reads release state from git. Everything else in this folder takes plain data.

/** @param {string[]} args */
function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/** Release tags (`vX.Y.Z`) reachable from HEAD, lowest version first. */
export function releaseTags() {
  const tags = git(['tag', '--merged', 'HEAD', '--list', 'v*']).split('\n').filter(Boolean);
  return tags
    .filter((tag) => versionOfTag(tag))
    .sort((a, b) => compareSemver(versionOfTag(a) ?? '', versionOfTag(b) ?? ''));
}

/** Every tag, merged or not: a version that has a tag anywhere cannot be used again. */
export function allTags() {
  return git(['tag', '--list']).split('\n').filter(Boolean);
}

/**
 * Commits after `tag` (all of them without one), newest first.
 * @param {string | undefined} tag
 */
export function commitsSince(tag) {
  const format = '%H%x1f%s%x1f%b%x1e';
  const out = git(['log', '--no-merges', `--format=${format}`, ...(tag ? [`${tag}..HEAD`] : [])]);
  return out
    .split('\x1e')
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [hash = '', subject = '', body = ''] = record.split('\x1f');
      return parseCommit({ hash, subject, body });
    });
}
