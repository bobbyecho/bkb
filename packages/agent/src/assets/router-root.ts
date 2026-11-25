import { stat } from 'node:fs/promises';
import { join, normalize, isAbsolute } from 'node:path';
import { readBounded } from './files';

// The routes folder Expo Router reads, relative to the app, as Expo's own bundle URL passes it
// (`transform.routerRoot`). Without it Metro looks for routes in `app/` and a project that keeps
// them elsewhere (`plugins: [["expo-router", { "root": "./src/routes" }]]`) loses every asset its
// screens use. Reads app.json and package.json only; app.config.js is never evaluated, so such a
// project gets Expo's default (`src/app` when it exists, else `app`).
export async function expoRouterRoot(projectRoot: string): Promise<string | undefined> {
  const manifest = await readJson(join(projectRoot, 'package.json'));
  if (!usesExpoRouter(manifest)) return undefined;
  const configured = configuredRoot(await readJson(join(projectRoot, 'app.json')));
  if (configured) return configured;
  return (await isDirectory(join(projectRoot, 'src', 'app'))) ? 'src/app' : 'app';
}

function usesExpoRouter(manifest: unknown): boolean {
  if (!isRecord(manifest)) return false;
  return ['dependencies', 'devDependencies'].some((field) => {
    const dependencies = manifest[field];
    return isRecord(dependencies) && 'expo-router' in dependencies;
  });
}

function configuredRoot(appJson: unknown): string | undefined {
  const expo = isRecord(appJson) && isRecord(appJson.expo) ? appJson.expo : undefined;
  if (!expo) return undefined;
  const extra = isRecord(expo.extra) && isRecord(expo.extra.router) ? expo.extra.router : {};
  const plugins: unknown[] = Array.isArray(expo.plugins) ? (expo.plugins as unknown[]) : [];
  const plugin = plugins.find((entry) => Array.isArray(entry) && entry[0] === 'expo-router');
  const options: unknown = Array.isArray(plugin) ? (plugin as unknown[])[1] : undefined;
  const root = extra.root ?? (isRecord(options) ? options.root : undefined);
  return typeof root === 'string' ? relativeFolder(root) : undefined;
}

// A folder inside the app, as a forward-slash path without a leading "./".
function relativeFolder(root: string): string | undefined {
  const folder = normalize(root).split('\\').join('/').replace(/\/+$/, '');
  if (!folder || folder === '.' || isAbsolute(folder) || folder.startsWith('..')) return undefined;
  return /^[a-zA-Z0-9_@./-]+$/.test(folder) ? folder : undefined;
}

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse((await readBounded(file, 262144)).toString('utf8')) as unknown;
  } catch {
    return undefined;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
