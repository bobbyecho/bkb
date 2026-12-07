import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { bumpVersion, compareSemver, isPrerelease, isSemver, tagFor } from './semver.mjs';

// The interactive part of a release: choose the version, edit the notes. Every question goes
// through an injected `ask`, so the rules are testable without a terminal.

/**
 * Why `version` cannot be released, or undefined when it can.
 * @param {string} version
 * @param {{ lastVersion?: string | undefined, tags: string[] }} context
 */
export function versionProblem(version, { lastVersion, tags }) {
  if (!isSemver(version)) return `"${version}" is not a semantic version (for example 1.2.3).`;
  if (tags.includes(tagFor(version))) return `The tag ${tagFor(version)} already exists.`;
  if (lastVersion && compareSemver(version, lastVersion) <= 0)
    return `${version} is not greater than the last release, ${lastVersion}.`;
  return undefined;
}

/**
 * The versions `major`, `minor` and `patch` stand for, or none when the last release is not stable.
 * @param {string | undefined} lastVersion
 */
export function bumpChoices(lastVersion) {
  if (!lastVersion || isPrerelease(lastVersion)) return undefined;
  return {
    major: bumpVersion(lastVersion, 'major'),
    minor: bumpVersion(lastVersion, 'minor'),
    patch: bumpVersion(lastVersion, 'patch'),
  };
}

/**
 * @param {string} answer what was typed
 * @param {string} recommended
 * @param {string | undefined} lastVersion
 */
export function interpretAnswer(answer, recommended, lastVersion) {
  const typed = answer.trim().replace(/^v(?=\d)/, '');
  if (!typed) return recommended;
  const choices = bumpChoices(lastVersion);
  const word = /** @type {'major' | 'minor' | 'patch'} */ (typed);
  return choices && ['major', 'minor', 'patch'].includes(typed) ? choices[word] : typed;
}

/**
 * Asks until the answer is a version that can be released.
 * @param {{
 *   ask: (question: string) => Promise<string>,
 *   write: (text: string) => void,
 *   lastVersion?: string | undefined,
 *   recommended: string,
 *   tags: string[],
 * }} input
 */
export async function askVersion({ ask, write, lastVersion, recommended, tags }) {
  const choices = bumpChoices(lastVersion);
  if (choices)
    write(
      `Choose: Enter ${recommended} · major ${choices.major} · minor ${choices.minor} · patch ${choices.patch} · or type a version\n`,
    );
  for (;;) {
    const version = interpretAnswer(
      await ask(`Version [${recommended}]: `),
      recommended,
      lastVersion,
    );
    const problem = versionProblem(version, { lastVersion, tags });
    if (!problem) return version;
    write(`${problem}\n`);
  }
}

/**
 * The editor when neither $VISUAL nor $EDITOR names one: vim where it is installed, else vi.
 * macOS `vi` exits with status 1 after any error message during the session (a mistyped command),
 * even when `:wq` saved the notes; vim fails only for a failed write or `:cq`.
 * @param {(command: string) => boolean} [installed]
 */
export function defaultEditor(
  installed = (command) =>
    spawnSync('sh', ['-c', `command -v ${command}`], { stdio: 'ignore' }).status === 0,
) {
  return installed('vim') ? 'vim' : 'vi';
}

/**
 * Lets the owner change the notes in their editor. The editor command comes from $VISUAL or
 * $EDITOR (`code --wait` works); empty notes are refused.
 * @param {string} notes
 * @param {{ editor: string }} options
 */
export async function editNotes(notes, { editor }) {
  const folder = await mkdtemp(join(tmpdir(), 'bkb-release-'));
  const file = join(folder, 'RELEASE_NOTES.md');
  try {
    await writeFile(file, notes + '\n');
    const result = spawnSync(`${editor} "${file}"`, { shell: true, stdio: 'inherit' });
    if (result.status !== 0) throw new Error(`The editor "${editor}" exited with an error.`);
    const edited = (await readFile(file, 'utf8')).trim();
    if (!edited) throw new Error('The release notes are empty.');
    return edited;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** A readline-backed `ask` on the terminal; resolves with '' when input ends. */
export function terminalAsk() {
  const lines = createInterface({ input: process.stdin, output: process.stderr });
  return {
    /** @param {string} question */
    ask: (question) => new Promise((resolve) => lines.question(question, resolve)),
    close: () => lines.close(),
  };
}
