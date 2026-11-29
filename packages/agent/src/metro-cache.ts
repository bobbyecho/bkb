import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const BABEL_FILES = [
  'babel.config.js',
  'babel.config.cjs',
  'babel.config.mjs',
  'babel.config.json',
  '.babelrc',
  '.babelrc.js',
  '.babelrc.json',
];
const CONFIG_FILE = 'bkb.config.json';
// Files the package manager rewrites on every install (npm, Yarn, pnpm). A change means the
// dependencies Metro cached are out of date.
const INSTALL_MARKERS = [
  'node_modules/.package-lock.json',
  'node_modules/.yarn-integrity',
  'node_modules/.modules.yaml',
];

async function read(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

// What a changed Babel setup or a newly paired machine leaves stale in Metro's transform
// cache: the last dependency install, every Babel config file's content, the `babel` key of package.json, and whether
// the BKB configuration file exists (its content is tracked by Metro itself), and the values the
// plugin reads from BKB's own data.
export async function babelFingerprint(root: string, bkbValues = ''): Promise<string> {
  const hash = createHash('sha256');
  for (const name of INSTALL_MARKERS)
    hash.update(name + '\0' + ((await read(join(root, name))) ?? '-'));
  for (const name of BABEL_FILES)
    hash.update(name + '\0' + ((await read(join(root, name))) ?? '-'));
  const babelKey = await packageBabelKey(root);
  hash.update('package.json#babel\0' + babelKey);
  // What the Babel plugin takes from BKB's data (the project's token, the listener address).
  hash.update('bkb\0' + bkbValues);
  hash.update(
    CONFIG_FILE + '\0' + ((await read(join(root, CONFIG_FILE))) === undefined ? '-' : '+'),
  );
  return hash.digest('hex');
}

async function packageBabelKey(root: string): Promise<string> {
  try {
    const manifest = JSON.parse((await read(join(root, 'package.json'))) ?? '{}') as {
      babel?: unknown;
    };
    return JSON.stringify(manifest.babel ?? '');
  } catch {
    return 'unreadable';
  }
}

// The fingerprint each project's Metro last started with, kept in the agent data directory.
export class CacheMemory {
  constructor(private readonly file: string) {}

  async changed(workspaceId: string, fingerprint: string): Promise<boolean> {
    return (await this.load())[workspaceId] !== fingerprint;
  }

  async remember(workspaceId: string, fingerprint: string): Promise<void> {
    const next = { ...(await this.load()), [workspaceId]: fingerprint };
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
    const temporary = this.file + '.tmp';
    await writeFile(temporary, JSON.stringify(next), { mode: 0o600 });
    await rename(temporary, this.file);
  }

  private async load(): Promise<Record<string, string>> {
    try {
      const value: unknown = JSON.parse((await read(this.file)) ?? '{}');
      return value && typeof value === 'object' ? (value as Record<string, string>) : {};
    } catch {
      return {};
    }
  }
}
