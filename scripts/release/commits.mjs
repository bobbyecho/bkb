// Reads commits as Conventional Commits (`type(scope)!: description`) and turns them into a
// version bump. This repository's history follows the format, with BKB task IDs in the
// description; a commit that does not is still counted, as a patch, and flagged.

/**
 * @typedef {object} Commit
 * @property {string} hash
 * @property {string} subject
 * @property {string} type       lower-case type, or '' when the subject is not conventional
 * @property {string} scope
 * @property {boolean} breaking
 * @property {string} description
 */

const CONVENTIONAL = /^([a-z]+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:/m;
// Housekeeping that nobody who installs the app needs to read about.
const QUIET_TYPES = new Set(['docs', 'test', 'chore', 'style', 'ci', 'build']);
const NOT_RELEASED = /^(Merge |chore\(release\))/;

/**
 * @param {{ hash: string, subject: string, body: string }} raw
 * @returns {Commit}
 */
export function parseCommit({ hash, subject, body }) {
  const match = CONVENTIONAL.exec(subject);
  return {
    hash,
    subject,
    type: match?.[1] ?? '',
    scope: match?.[2] ?? '',
    breaking: !!match?.[3] || BREAKING_FOOTER.test(body),
    description: match?.[4] ?? subject,
  };
}

/**
 * Commits that belong to a release: no merges and no earlier release commits.
 * @param {Commit[]} commits
 */
export const releasable = (commits) => commits.filter((c) => !NOT_RELEASED.test(c.subject));

/** @param {Commit} commit */
export const isQuiet = (commit) => !commit.breaking && QUIET_TYPES.has(commit.type);

/**
 * @typedef {object} Recommendation
 * @property {'major' | 'minor' | 'patch' | 'none'} bump
 * @property {string} reason  for example "minor: 4 feat, 6 fix"
 * @property {number} unconventional  commits that do not follow the format
 */

/**
 * @param {Commit[]} commits
 * @returns {Recommendation}
 */
export function recommendBump(commits) {
  const counted = releasable(commits);
  const count = (/** @type {(c: Commit) => boolean} */ test) => counted.filter(test).length;
  const breaking = count((c) => c.breaking);
  const features = count((c) => c.type === 'feat');
  const loud = counted.filter((c) => !isQuiet(c));
  const unconventional = count((c) => !c.type);
  /** @type {Recommendation['bump']} */
  const bump = breaking ? 'major' : features ? 'minor' : loud.length ? 'patch' : 'none';
  if (bump === 'none') return { bump, unconventional, reason: 'only docs, test or chore commits' };
  const parts = [
    breaking && `${breaking} breaking`,
    features && `${features} feat`,
    count((c) => c.type === 'fix') && `${count((c) => c.type === 'fix')} fix`,
    count((c) => c.type === 'perf') && `${count((c) => c.type === 'perf')} perf`,
  ].filter(Boolean);
  return { bump, unconventional, reason: `${bump}: ${parts.join(', ') || `${loud.length} other`}` };
}
