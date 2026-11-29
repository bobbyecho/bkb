// Version numbers as `bkb update` reads them. No semver library: the CLI runs on Node 14 as one
// bundled file, and a version here is x.y.z with an optional pre-release.

interface Version {
  numbers: [number, number, number];
  pre: string[];
}

export function parseVersion(text: string): Version | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(text.trim());
  if (!match) return undefined;
  return {
    numbers: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ? match[4].split('.') : [],
  };
}

// The version a dependency range pins when it starts with one ("1.0.0", "^1.0.0", "~1.2.3");
// undefined for a tag, a file or workspace link, or a range with no single version.
export function declaredVersion(range: unknown): string | undefined {
  if (typeof range !== 'string') return undefined;
  const match = /^[~^=v\s]*(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\s*$/.exec(range);
  return match?.[1];
}

function comparePre(a: string[], b: string[]): number {
  // A release is newer than its own pre-releases.
  if (!a.length || !b.length) return a.length === b.length ? 0 : a.length ? -1 : 1;
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const left = a[index];
    const right = b[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const numeric = /^\d+$/.test(left) && /^\d+$/.test(right);
    if (numeric && Number(left) !== Number(right)) return Number(left) < Number(right) ? -1 : 1;
    if (!numeric && left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

// Negative when `a` is older than `b`, positive when newer, 0 when equal; undefined when either
// is not a version.
export function compareVersions(a: string, b: string): number | undefined {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return undefined;
  for (let index = 0; index < 3; index++) {
    const difference = (left.numbers[index] ?? 0) - (right.numbers[index] ?? 0);
    if (difference) return difference;
  }
  return comparePre(left.pre, right.pre);
}
