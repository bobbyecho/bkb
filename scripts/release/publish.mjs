import { isPrerelease } from './semver.mjs';

// The parts of a release that leave this Mac: the npm packages, the GitHub release and the
// checksum file. Each external call goes through an injected port, so what happens in which
// order is tested without publishing anything.

/** The published packages, in the order they are published: the core before what depends on it. */
export const PUBLISHED = [
  { dir: 'packages/sdk', name: '@bkbdev/core' },
  { dir: 'packages/plugins/renders', name: '@bkbdev/plugin-renders' },
  { dir: 'packages/plugins/zustand', name: '@bkbdev/plugin-zustand' },
  { dir: 'packages/plugins/react-query', name: '@bkbdev/plugin-react-query' },
  { dir: 'packages/plugins/sqlite', name: '@bkbdev/plugin-sqlite' },
  { dir: 'packages/cli', name: '@bkbdev/cli' },
];

/**
 * The file `pnpm pack` writes for a package.
 * @param {string} name
 * @param {string} version
 */
export const tarballName = (name, version) =>
  `${name.replace('@', '').replace('/', '-')}-${version}.tgz`;

/** A pre-release must not become what `npm install` picks: it goes under the `next` tag. */
/** @param {string} version */
export const npmTag = (version) => (isPrerelease(version) ? 'next' : 'latest');

/**
 * The `SHA256SUMS.txt` format, readable by `shasum -a 256 -c`.
 * @param {Array<{ name: string, hash: string }>} entries
 */
export const checksumLines = (entries) =>
  entries.map(({ name, hash }) => `${hash}  ${name}`).join('\n') + '\n';

/**
 * @typedef {object} NpmPort
 * @property {(name: string, version: string) => Promise<boolean>} isPublished
 * @property {(tarball: string, options: { tag: string, dryRun: boolean }) => Promise<void>} publish
 */

/**
 * Publishes every package that is not on npm yet, one at a time. A version npm already has is
 * skipped, which is what makes a retry after a failure safe; the packages done so far are
 * reported as they finish so they can be remembered.
 * @param {{
 *   npm: NpmPort, version: string, directory: string, dryRun: boolean, done: string[],
 *   say: (text: string) => void, finished: (name: string) => Promise<void>,
 * }} input
 */
export async function publishPackages({ npm, version, directory, dryRun, done, say, finished }) {
  for (const { name } of PUBLISHED) {
    if (done.includes(name)) continue;
    if (await npm.isPublished(name, version)) {
      say(`= ${name}@${version} is already on npm\n`);
    } else {
      say(`${dryRun ? '~ would publish' : '+ publishing'} ${name}@${version}\n`);
      await npm.publish(`${directory}/${tarballName(name, version)}`, {
        tag: npmTag(version),
        dryRun,
      });
    }
    if (!dryRun) await finished(name);
  }
}

/**
 * @typedef {object} GhPort
 * @property {(tag: string) => Promise<{ draft: boolean } | undefined>} release
 * @property {(options: { tag: string, title: string, notesFile: string, prerelease: boolean, files: string[] }) => Promise<void>} createDraft
 * @property {(tag: string, files: string[]) => Promise<void>} upload
 * @property {(tag: string) => Promise<void>} publish
 */

/**
 * A draft release with the notes and every artifact, or, when a draft is already there from an
 * earlier attempt, its artifacts replaced. A release that is already public is an error.
 * @param {{ gh: GhPort, tag: string, version: string, notesFile: string, prerelease: boolean, files: string[] }} input
 */
export async function ensureDraftRelease({ gh, tag, version, notesFile, prerelease, files }) {
  const existing = await gh.release(tag);
  if (existing && !existing.draft) throw new Error(`The release ${tag} is already public.`);
  if (existing) return gh.upload(tag, files);
  return gh.createDraft({ tag, title: `BKB ${version}`, notesFile, prerelease, files });
}
