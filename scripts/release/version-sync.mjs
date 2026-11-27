import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// One version for the desktop app and every published package. The root package.json holds it;
// this module copies it to everything else that has to say the same thing.

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

/** @param {string} version */
export function isSemver(version) {
  return SEMVER.test(version);
}

const MANIFESTS = [
  'package.json',
  'apps/desktop/package.json',
  'packages/agent/package.json',
  'packages/protocol/package.json',
  'packages/cli/package.json',
  'packages/sdk/package.json',
  'packages/plugins/renders/package.json',
  'packages/plugins/zustand/package.json',
  'packages/plugins/react-query/package.json',
];
const PODSPEC = 'packages/sdk/inspector/BKBInspector.podspec';
// Fixtures install packed archives whose file names carry the version.
const ARCHIVE = /(bkbdev-(?:core|plugin-[a-z-]+)-)\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(\.tgz)/g;
const MANIFEST_VERSION = /^(\s*"version":\s*")[^"]+(")/m;
// A range, never a `file:` reference: fixtures list the core archive under the same key.
const PEER_ON_CORE = /("@bkbdev\/core":\s*")[>^~=][^"]*(")/g;
const LOCKED_PACKAGE = /("node_modules\/@bkbdev\/[a-z-]+":\s*\{\s*"version":\s*")[^"]+(")/g;
const PODSPEC_VERSION = /(spec\.version\s*=\s*')[^']+(')/;

// A fixture's package.json names packed archives; its lockfile also records what npm
// installed from them and the range each plugin asks of the core.
function withFixtureVersion(text, version) {
  return text
    .replace(ARCHIVE, `$1${version}$2`)
    .replace(LOCKED_PACKAGE, `$1${version}$2`)
    .replace(PEER_ON_CORE, `$1^${version}$2`);
}

/**
 * The new text of one file, or the same text when it already says `version`.
 * @param {string} path repository-relative path
 * @param {string} text
 * @param {string} version
 * @returns {string}
 */
export function withVersion(path, text, version) {
  if (path === PODSPEC) return text.replace(PODSPEC_VERSION, `$1${version}$2`);
  if (path.startsWith('fixtures/')) return withFixtureVersion(text, version);
  const withOwn = text.replace(MANIFEST_VERSION, `$1${version}$2`);
  // A plugin needs the core of its own release: both are published together.
  return path.startsWith('packages/plugins/')
    ? withOwn.replace(PEER_ON_CORE, `$1^${version}$2`)
    : withOwn;
}

async function fixtureFiles(root) {
  const names = await readdir(join(root, 'fixtures'), { withFileTypes: true });
  return names
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) =>
      ['package.json', 'package-lock.json'].map((f) => `fixtures/${entry.name}/${f}`),
    );
}

async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

async function versionedFiles(root) {
  const paths = [...MANIFESTS, PODSPEC, ...(await fixtureFiles(root))];
  /** @type {Map<string, string>} */
  const files = new Map();
  for (const path of paths) {
    const text = await readIfPresent(join(root, path));
    if (text !== undefined) files.set(path, text);
  }
  return files;
}

/**
 * @param {string} [root]
 * @returns {Promise<string>}
 */
export async function readVersion(root = '.') {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  return manifest.version;
}

/**
 * Writes `version` everywhere and returns the files that changed.
 * @param {string} root
 * @param {string} version
 * @returns {Promise<string[]>}
 */
export async function syncVersions(root, version) {
  if (!isSemver(version)) throw new Error(`"${version}" is not a semantic version.`);
  /** @type {string[]} */
  const changed = [];
  for (const [path, text] of await versionedFiles(root)) {
    const next = withVersion(path, text, version);
    if (next === text) continue;
    await writeFile(join(root, path), next);
    changed.push(path);
  }
  return changed;
}

/**
 * The files that do not say `version` yet; empty when the repository is consistent.
 * @param {string} root
 * @param {string} version
 * @returns {Promise<string[]>}
 */
export async function versionMismatches(root, version) {
  /** @type {string[]} */
  const stale = [];
  for (const [path, text] of await versionedFiles(root))
    if (withVersion(path, text, version) !== text) stale.push(path);
  return stale;
}
