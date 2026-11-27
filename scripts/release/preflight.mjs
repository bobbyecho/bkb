// Everything that has to be true before a release starts. Every problem is reported at once,
// so a release that cannot start tells the owner all of it in one go.

/**
 * @typedef {object} GitPort
 * @property {() => string} status          `git status --porcelain`
 * @property {() => string} branch
 * @property {() => string} head
 * @property {() => string} remoteUrl       the URL of `origin`
 * @property {() => string | undefined} fetchRemoteMain  fetches, then the SHA of origin/main, or undefined
 * @property {(ancestor: string, descendant: string) => boolean} isAncestor
 * @property {(tag: string) => boolean} hasTag
 */

/** The `owner/repo` of a GitHub URL, in any of its common spellings. */
/** @param {string} url */
export function repoSlug(url) {
  const match = /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?\/?$/.exec(url.trim());
  return match?.[1];
}

/**
 * @param {{
 *   git: GitPort, repository: string, authenticated: { gh: boolean, npm: string | undefined },
 *   resuming: boolean,
 * }} input  repository is the `owner/repo` the release belongs to
 * @returns {string[]}
 */
export function preflightProblems({ git, repository, authenticated, resuming }) {
  const problems = [];
  if (git.status().trim())
    problems.push('The working tree has uncommitted changes. Commit or stash them first.');
  if (git.branch() !== 'main' && !resuming)
    problems.push(`Releases are made from main, not ${git.branch()}.`);
  if (repoSlug(git.remoteUrl()) !== repository)
    problems.push(`origin is ${git.remoteUrl()}, not github.com/${repository}.`);
  const remoteMain = git.fetchRemoteMain();
  if (remoteMain && remoteMain !== git.head() && !git.isAncestor(remoteMain, git.head()))
    problems.push(
      'origin/main has commits that are not in this branch (a different history, or newer work). Merge or rebase it first; for the license-only first commit GitHub creates, `git merge --allow-unrelated-histories -s ours origin/main` keeps this tree.',
    );
  if (!authenticated.gh) problems.push('The GitHub CLI is not logged in. Run: gh auth login');
  if (!authenticated.npm) problems.push('npm is not logged in. Run: npm login');
  return problems;
}
