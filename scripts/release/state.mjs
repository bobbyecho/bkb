import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// What a release in progress remembers, so `pnpm release --resume` can carry on after a failure
// without redoing, or repeating, a step that already changed something outside this Mac.

/**
 * @typedef {object} ReleaseState
 * @property {string} version
 * @property {string} tag
 * @property {boolean} prerelease
 * @property {boolean} dryRun
 * @property {boolean} unsigned
 * @property {string} startSha     HEAD before the release commit
 * @property {string} [commitSha]  the release commit, once made
 * @property {string} notes
 * @property {string[]} files      artifacts to upload, once built
 * @property {boolean} confirmed   the owner typed the version
 * @property {{ prepare: boolean, artifacts: boolean, draft: boolean, npm: string[], push: boolean, publish: boolean }} done
 */

/** @param {string} root */
export const stateFile = (root) => join(root, '.bkb-local/release/state.json');

/**
 * @param {{ version: string, tag: string, prerelease: boolean, dryRun: boolean, unsigned: boolean, startSha: string, notes: string }} input
 * @returns {ReleaseState}
 */
export function newState(input) {
  return {
    ...input,
    files: [],
    confirmed: false,
    done: { prepare: false, artifacts: false, draft: false, npm: [], push: false, publish: false },
  };
}

/**
 * @param {string} root
 * @returns {Promise<ReleaseState | undefined>}
 */
export async function loadState(root) {
  try {
    return JSON.parse(await readFile(stateFile(root), 'utf8'));
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return undefined;
    throw error;
  }
}

/**
 * @param {string} root
 * @param {ReleaseState} state
 */
export async function saveState(root, state) {
  await mkdir(dirname(stateFile(root)), { recursive: true });
  await writeFile(stateFile(root), JSON.stringify(state, null, 2) + '\n');
}

/** @param {string} root */
export const clearState = (root) => rm(stateFile(root), { force: true });
