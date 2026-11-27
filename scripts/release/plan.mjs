import { baseVersion, bumpVersion, isPrerelease, tagFor, versionOfTag } from './semver.mjs';
import { recommendBump } from './commits.mjs';
import { renderInitialNotes, renderNotes } from './notes.mjs';
import { askVersion } from './prompt.mjs';

// Decides what the next release is: which version, and what the notes say. It reads state
// through an injected `git` and changes nothing, so `pnpm release:next` can run it any time.

/** @typedef {import('./commits.mjs').Commit} Commit */

/**
 * @typedef {object} Git
 * @property {() => string[]} releaseTags  `vX.Y.Z` tags reachable from HEAD, lowest first
 * @property {() => string[]} allTags
 * @property {(tag: string | undefined) => Commit[]} commitsSince
 */

/**
 * The version to offer. The first release is the version the repository already says; after a
 * pre-release the offer is to release it; otherwise the commits decide, and when they are all
 * housekeeping the offer is a patch with a warning.
 * @param {{ lastVersion: string | undefined, currentVersion: string, commits: Commit[] }} input
 */
export function recommend({ lastVersion, currentVersion, commits }) {
  if (!lastVersion) return { version: currentVersion, reason: 'first release', warning: undefined };
  if (isPrerelease(lastVersion))
    return {
      version: baseVersion(lastVersion),
      reason: `releases ${lastVersion}`,
      warning: undefined,
    };
  const { bump, reason, unconventional } = recommendBump(commits);
  const kind = bump === 'none' ? 'patch' : bump;
  const notes = [
    bump === 'none' &&
      'Only docs, test or chore commits since the last release: nothing users will notice.',
    unconventional &&
      `${unconventional} commit(s) do not follow Conventional Commits and count as patch.`,
  ].filter(Boolean);
  return {
    version: bumpVersion(lastVersion, kind),
    reason,
    warning: notes.length ? notes.join(' ') : undefined,
  };
}

/**
 * What `pnpm release:next` prints.
 * @param {{ lastTag: string | undefined, commits: Commit[], recommended: ReturnType<typeof recommend> }} input
 */
export function describePlan({ lastTag, commits, recommended }) {
  const rows = [
    lastTag
      ? `Last release   ${lastTag} (${commits.length} commits since)`
      : `Last release   none (${commits.length} commits in total)`,
    `Recommended    ${recommended.version}  (${recommended.reason})`,
  ];
  if (recommended.warning) rows.push(`Note           ${recommended.warning}`);
  return rows.join('\n');
}

/**
 * Reads the repository state and recommends a version.
 * @param {{ git: Git, currentVersion: string }} input
 */
export function gatherPlan({ git, currentVersion }) {
  const lastTag = git.releaseTags().at(-1);
  const lastVersion = lastTag ? versionOfTag(lastTag) : undefined;
  const commits = git.commitsSince(lastTag);
  const recommended = recommend({ lastVersion, currentVersion, commits });
  return { lastTag, lastVersion, commits, recommended };
}

/**
 * Chooses the version with the owner and drafts the notes. Nothing is written.
 * @param {{
 *   git: Git,
 *   currentVersion: string,
 *   repoUrl: string,
 *   ask: (question: string) => Promise<string>,
 *   write: (text: string) => void,
 * }} input
 */
export async function planRelease({ git, currentVersion, repoUrl, ask, write }) {
  const { lastTag, lastVersion, commits, recommended } = gatherPlan({ git, currentVersion });
  write(`${describePlan({ lastTag, commits, recommended })}\n\n`);
  const version = await askVersion({
    ask,
    write,
    lastVersion,
    recommended: recommended.version,
    tags: git.allTags(),
  });
  const tag = tagFor(version);
  const notes = lastTag
    ? renderNotes({ commits, repoUrl, previousTag: lastTag, tag })
    : renderInitialNotes({ repoUrl });
  return { version, tag, notes, prerelease: isPrerelease(version) };
}
