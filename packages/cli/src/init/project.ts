import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { NOT_REACT_NATIVE_MESSAGE } from '@bkb/protocol/bkb-config';
import type { PackageManager } from '@bkb/protocol/package-manager';
import { readJsonFile } from '../../../agent/src/json-file';
import { detectRunEngine } from '../../../agent/src/run-engine';
import { CliError } from '../result';

export interface ProjectInfo {
  root: string;
  name: string;
  // Which CLI builds and starts the app (the agent's rule): Expo, or the React Native CLI.
  // A bare React Native app can list the `expo` package for Expo modules and still be the latter.
  isExpo: boolean;
  hasExpoPackage: boolean;
  hasCore: boolean;
  // The package.json "main" value, as written.
  main: string | undefined;
  manager: PackageManager;
}

interface PackageJson {
  name?: unknown;
  main?: unknown;
  packageManager?: unknown;
  dependencies?: Record<string, unknown>;
  devDependencies?: Record<string, unknown>;
}

const LOCKFILES: Array<[string, PackageManager]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
];

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

// The nearest lockfile wins, looking up through parent folders for monorepo roots.
async function detectManager(root: string, declared: unknown): Promise<PackageManager> {
  let directory = root;
  for (let level = 0; level < 6; level++) {
    for (const [file, manager] of LOCKFILES)
      if (await exists(join(directory, file))) return manager;
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  const name = typeof declared === 'string' ? declared.split('@')[0] : undefined;
  return name === 'pnpm' || name === 'yarn' ? name : 'npm';
}

// The project's name in BKB: the package name, else the app's display name, else the folder's.
async function projectName(root: string, packageName: unknown): Promise<string> {
  if (typeof packageName === 'string' && packageName) return packageName;
  const config = (await readJsonFile(join(root, 'app.json'))) as
    { name?: unknown; displayName?: unknown; expo?: { name?: unknown } } | undefined;
  const display = [config?.expo?.name, config?.displayName, config?.name].find(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
  return display ?? basename(root);
}

export async function readProjectInfo(directory: string): Promise<ProjectInfo> {
  const root = await realpath(resolve(directory)).catch(() => {
    throw new CliError(`Folder not found: ${directory}`);
  });
  const text = await readFile(join(root, 'package.json'), 'utf8').catch(() => {
    throw new CliError(`No package.json in ${root}. Run this inside your app folder.`);
  });
  let metadata: PackageJson;
  try {
    metadata = JSON.parse(text) as PackageJson;
  } catch {
    throw new CliError(`package.json in ${root} is not valid JSON.`);
  }
  const dependencies = { ...metadata.devDependencies, ...metadata.dependencies };
  if (!dependencies['react-native']) throw new CliError(NOT_REACT_NATIVE_MESSAGE);
  return {
    root,
    name: await projectName(root, metadata.name),
    isExpo: (await detectRunEngine(root, !!dependencies.expo)) === 'expo',
    hasExpoPackage: !!dependencies.expo,
    hasCore: !!dependencies['@bkbdev/core'],
    main: typeof metadata.main === 'string' ? metadata.main : undefined,
    manager: await detectManager(root, metadata.packageManager),
  };
}
