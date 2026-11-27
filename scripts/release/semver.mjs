// Semantic versions for the release tooling: validate, compare, bump. Pre-release versions
// (`1.1.0-beta.1`) follow the precedence rules of semver.org.

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

/** @typedef {'major' | 'minor' | 'patch'} BumpKind */
/** @typedef {{ major: number, minor: number, patch: number, prerelease: string[] }} Parsed */

/** @param {string} version */
export function isSemver(version) {
  return SEMVER.test(version);
}

/**
 * @param {string} version
 * @returns {Parsed}
 */
export function parseSemver(version) {
  const match = SEMVER.exec(version);
  if (!match) throw new Error(`"${version}" is not a semantic version.`);
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

/** @param {string} version */
export function isPrerelease(version) {
  return parseSemver(version).prerelease.length > 0;
}

/**
 * The version without its pre-release part: `1.1.0-beta.1` is released as `1.1.0`.
 * @param {string} version
 */
export function baseVersion(version) {
  const { major, minor, patch } = parseSemver(version);
  return `${major}.${minor}.${patch}`;
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {-1 | 0 | 1}
 */
function compareIdentifiers(a, b) {
  const numeric = [/^\d+$/.test(a), /^\d+$/.test(b)];
  if (numeric[0] && numeric[1]) return Math.sign(Number(a) - Number(b));
  if (numeric[0] !== numeric[1]) return numeric[0] ? -1 : 1;
  return a === b ? 0 : a < b ? -1 : 1;
}

/**
 * @param {string[]} a
 * @param {string[]} b
 * @returns {-1 | 0 | 1}
 */
function comparePrerelease(a, b) {
  if (!a.length || !b.length) return a.length === b.length ? 0 : a.length ? -1 : 1;
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    if (a[index] === undefined) return -1;
    if (b[index] === undefined) return 1;
    const result = compareIdentifiers(a[index], b[index]);
    if (result) return result;
  }
  return 0;
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {-1 | 0 | 1}
 */
export function compareSemver(a, b) {
  const left = parseSemver(a);
  const right = parseSemver(b);
  for (const part of /** @type {const} */ (['major', 'minor', 'patch'])) {
    if (left[part] !== right[part]) return left[part] < right[part] ? -1 : 1;
  }
  return comparePrerelease(left.prerelease, right.prerelease);
}

/**
 * The next release after a stable version.
 * @param {string} version
 * @param {BumpKind} kind
 */
export function bumpVersion(version, kind) {
  const { major, minor, patch } = parseSemver(version);
  if (kind === 'major') return `${major + 1}.0.0`;
  return kind === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
}

/** @param {string} version */
export const tagFor = (version) => `v${version}`;

/**
 * The version a `v1.2.3` tag names, or undefined for any other tag.
 * @param {string} tag
 */
export function versionOfTag(tag) {
  return tag.startsWith('v') && isSemver(tag.slice(1)) ? tag.slice(1) : undefined;
}
