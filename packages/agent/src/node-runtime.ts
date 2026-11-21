import { existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

export interface NodeRuntime {
  path: string;
  version: string | undefined;
}

interface Finder {
  home: string;
  pathValue: string | undefined;
  exists: (path: string) => boolean;
  list: (directory: string) => string[];
}

const defaultFinder = (): Finder => ({
  home: homedir(),
  pathValue: process.env.PATH,
  exists: existsSync,
  list: (directory) => {
    try {
      return readdirSync(directory);
    } catch {
      return [];
    }
  },
});

// The Node version a project asks for in .nvmrc, .node-version or .tool-versions.
export async function requestedNodeVersion(root: string): Promise<string | undefined> {
  for (const file of ['.nvmrc', '.node-version']) {
    const text = await readFile(join(root, file), 'utf8').catch(() => '');
    const version = text.trim().replace(/^v/, '');
    if (/^\d+(\.\d+){0,2}$/.test(version)) return version;
  }
  const tools = await readFile(join(root, '.tool-versions'), 'utf8').catch(() => '');
  return /^nodejs\s+v?(\d+(?:\.\d+){0,2})\s*$/m.exec(tools)?.[1];
}

// Installed Node versions from nvm, fnm, Volta and asdf, found without a login shell.
export function installedNodes(finder: Finder = defaultFinder()): NodeRuntime[] {
  const managers = [
    { root: join(finder.home, '.nvm/versions/node'), bin: 'bin/node' },
    { root: join(finder.home, '.local/share/fnm/node-versions'), bin: 'installation/bin/node' },
    {
      root: join(finder.home, 'Library/Application Support/fnm/node-versions'),
      bin: 'installation/bin/node',
    },
    { root: join(finder.home, '.volta/tools/image/node'), bin: 'bin/node' },
    { root: join(finder.home, '.asdf/installs/nodejs'), bin: 'bin/node' },
  ];
  return managers.flatMap(({ root, bin }) =>
    finder
      .list(root)
      .map((name) => ({ path: join(root, name, bin), version: name.replace(/^v/, '') }))
      .filter((node) => /^\d+\.\d+\.\d+$/.test(node.version) && finder.exists(node.path)),
  );
}

// The project's Node: the highest installed version matching its request, else a Node on
// PATH or from Homebrew when the project states no version.
export async function resolveNode(
  root: string,
  finder: Finder = defaultFinder(),
): Promise<NodeRuntime> {
  const requested = await requestedNodeVersion(root);
  if (requested) {
    const matches = installedNodes(finder)
      .filter((node) => node.version === requested || node.version?.startsWith(requested + '.'))
      .sort((left, right) => compareVersions(right.version ?? '', left.version ?? ''));
    if (matches[0]) return matches[0];
    throw new Error(
      `Node ${requested} (from the project) is not installed. Install it with nvm, fnm, Volta or asdf.`,
    );
  }
  const directories = [
    ...(finder.pathValue ?? '').split(delimiter),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
  const onPath = directories
    .filter(Boolean)
    .map((dir) => join(dir, 'node'))
    .find(finder.exists);
  if (onPath) return { path: onPath, version: undefined };
  const newest = installedNodes(finder).sort((left, right) =>
    compareVersions(right.version ?? '', left.version ?? ''),
  )[0];
  if (newest) return newest;
  throw new Error('Node.js was not found. Install Node.js or add a .nvmrc to the project.');
}

function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < 3; index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}
