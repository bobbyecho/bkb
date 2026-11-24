import { execFile } from 'node:child_process';
import { appendFile, chmod, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { PairingFileState, Project } from '@bkb/protocol';
import { parseJsonFrame } from '@bkb/protocol';
import { chooseMetroPort } from './metro-port';

export const PAIRING_FILE = 'bkb.config.json';
const LEGACY_PAIRING_FILE = 'bkb.local.json';
const PLACEHOLDER_PROJECT = 'replace-with-local-pairing';
const PLACEHOLDER_APP = 'replace.with.your.application.id';
const APP_ID = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_-]*)+$/;

// Native application ID from Expo config, Android Gradle or the iOS project, in that order.
export async function detectAppId(root: string): Promise<string | undefined> {
  const candidates = [
    await expoAppId(root),
    await matchFile(
      join(root, 'android/app/build.gradle'),
      /applicationId\s*=?\s*["']([^"']+)["']/,
    ),
    await matchFile(
      join(root, 'android/app/build.gradle.kts'),
      /applicationId\s*=\s*["']([^"']+)["']/,
    ),
    await iosBundleId(root),
  ];
  return candidates.find((value): value is string => !!value && APP_ID.test(value));
}

// Earlier versions named the file bkb.local.json. It becomes bkb.config.json, unless the new
// file already exists, so a developer's existing pairing keeps working after an update.
async function migrateLegacyFile(root: string): Promise<boolean> {
  const exists = (path: string): Promise<boolean> =>
    stat(path).then(
      () => true,
      () => false,
    );
  if (!(await exists(join(root, LEGACY_PAIRING_FILE))) || (await exists(join(root, PAIRING_FILE))))
    return false;
  await rename(join(root, LEGACY_PAIRING_FILE), join(root, PAIRING_FILE));
  return true;
}

// Writes the development pairing file when it is missing, still the disabled example,
// or already belongs to this project. A file paired with another project is left alone.
export async function writePairingFile(
  project: Project,
  endpoint: string,
  takenPorts: Set<number> = new Set(),
  // Ports that must not be chosen, such as one another project's Metro is serving.
  busyPorts: Set<number> = new Set(),
): Promise<PairingFileState> {
  const migrated = await migrateLegacyFile(project.root);
  const path = join(project.root, PAIRING_FILE);
  const existing = await readJson(path);
  const owned =
    !existing ||
    existing.projectId === project.id ||
    existing.projectId === PLACEHOLDER_PROJECT ||
    existing.enabled === false;
  if (!owned) return pairingState(project, 'foreign', undefined, undefined, migrated);
  const previousApp = typeof existing?.app?.id === 'string' ? existing.app.id : undefined;
  const appId =
    previousApp && previousApp !== PLACEHOLDER_APP && APP_ID.test(previousApp)
      ? previousApp
      : await detectAppId(project.root);
  const savedPort = typeof existing?.metro?.port === 'number' ? existing.metro.port : undefined;
  const port = await chooseMetroPort(
    savedPort && !busyPorts.has(savedPort) ? savedPort : undefined,
    busyPorts.size ? [] : project.metroEndpoints,
    new Set([...takenPorts, ...busyPorts]),
  );
  const setup = {
    enabled: true,
    projectId: project.id,
    connection: { endpoint, token: project.token },
    app: { id: appId ?? PLACEHOLDER_APP, name: project.name },
    metro: { port },
  };
  await writeFile(path, JSON.stringify(setup, null, 2) + '\n', { mode: 0o600 });
  await chmod(path, 0o600);
  return pairingState(project, appId ? 'current' : 'needs-app-id', appId, port, migrated);
}

export async function readPairingState(project: Project): Promise<PairingFileState> {
  const migrated = await migrateLegacyFile(project.root);
  const existing = await readJson(join(project.root, PAIRING_FILE));
  if (!existing) return pairingState(project, 'missing', undefined, undefined, migrated);
  if (existing.projectId !== project.id)
    return pairingState(project, 'foreign', undefined, undefined, migrated);
  const appId = typeof existing.app?.id === 'string' ? existing.app.id : undefined;
  const port = typeof existing.metro?.port === 'number' ? existing.metro.port : undefined;
  return pairingState(
    project,
    appId && appId !== PLACEHOLDER_APP ? 'current' : 'needs-app-id',
    appId,
    port,
    migrated,
  );
}

export async function ignorePairingFile(project: Project): Promise<void> {
  if ((await gitIgnored(project.root)) !== false) return;
  const path = join(project.root, '.gitignore');
  const current = await readFile(path, 'utf8').catch(() => '');
  const prefix = current && !current.endsWith('\n') ? '\n' : '';
  await appendFile(path, `${prefix}${PAIRING_FILE}\n`);
}

async function pairingState(
  project: Project,
  status: PairingFileState['status'],
  appId: string | undefined,
  metroPort: number | undefined,
  migrated = false,
): Promise<PairingFileState> {
  const ignored = await gitIgnored(project.root);
  const tracked = await gitTracked(project.root);
  return {
    workspaceId: project.workspaceId,
    status,
    ...(appId ? { appId } : {}),
    ...(metroPort ? { metroPort } : {}),
    ...(ignored === undefined ? {} : { ignored }),
    ...(tracked ? { tracked } : {}),
    ...(migrated ? { migrated } : {}),
  };
}

// The file holds a token; a committed copy would publish it.
async function gitTracked(root: string): Promise<boolean> {
  try {
    await promisify(execFile)('git', ['ls-files', '--error-unmatch', PAIRING_FILE], {
      cwd: root,
      timeout: 4000,
    });
    return true;
  } catch {
    return false;
  }
}

// true/false from `git check-ignore`; undefined outside a Git work tree or without Git.
async function gitIgnored(root: string): Promise<boolean | undefined> {
  try {
    await promisify(execFile)('git', ['check-ignore', '-q', PAIRING_FILE], {
      cwd: root,
      timeout: 4000,
    });
    return true;
  } catch (error) {
    return (error as { code?: unknown }).code === 1 ? false : undefined;
  }
}

interface PairingJson {
  enabled?: unknown;
  projectId?: unknown;
  app?: { id?: unknown };
  metro?: { port?: unknown };
}

async function readJson(path: string): Promise<PairingJson | undefined> {
  try {
    const value = parseJsonFrame(await readFile(path, 'utf8'));
    return value && typeof value === 'object' ? value : undefined;
  } catch {
    return undefined;
  }
}

async function expoAppId(root: string): Promise<string | undefined> {
  const config = (await readJson(join(root, 'app.json'))) as
    | { expo?: { android?: { package?: unknown }; ios?: { bundleIdentifier?: unknown } } }
    | undefined;
  const value = config?.expo?.android?.package ?? config?.expo?.ios?.bundleIdentifier;
  return typeof value === 'string' ? value : undefined;
}

async function iosBundleId(root: string): Promise<string | undefined> {
  const entries = await readdir(join(root, 'ios')).catch(() => []);
  for (const entry of entries.filter((name) => name.endsWith('.xcodeproj'))) {
    const id = await matchFile(
      join(root, 'ios', entry, 'project.pbxproj'),
      /PRODUCT_BUNDLE_IDENTIFIER = "?([A-Za-z0-9._-]+)"?;/,
    );
    if (id) return id;
  }
  return undefined;
}

async function matchFile(path: string, pattern: RegExp): Promise<string | undefined> {
  const content = await readFile(path, 'utf8').catch(() => '');
  return pattern.exec(content)?.[1];
}
