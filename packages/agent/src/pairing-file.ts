import { chmod, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BkbConfigFile } from '@bkb/protocol/bkb-config';
import type { PairingFileState, Project } from '@bkb/protocol/models';
import {
  APP_ID_PATTERN as APP_ID,
  PAIRING_FILE,
  DEFAULT_SDK_ENDPOINT,
  PLACEHOLDER_APP_ID as PLACEHOLDER_APP,
  buildBkbConfig,
} from '@bkb/protocol/bkb-config';
import { detectAppId } from './app-id';
import { ensureGitignored, gitIgnored, gitTracked } from './gitignore';
import { readJsonFile } from './json-file';
import { chooseMetroPort } from './metro-port';

// The command-line tool bundles this module: keep it free of APIs newer than Node 14.
const LEGACY_PAIRING_FILE = 'bkb.local.json';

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

export interface PairingPlan {
  // The file that would be written; undefined when it belongs to another project.
  setup: BkbConfigFile | undefined;
  appId: string | undefined;
  metroPort: number | undefined;
}

// Decides what the pairing file should hold without writing it: a missing file, or one that
// already belongs to this project (an older shape is rewritten, the developer's app name and
// saved Metro port are kept). A file paired with another project yields no setup.
export async function planPairingFile(
  project: Project,
  endpoint: string,
  takenPorts: Set<number> = new Set(),
  // Ports that must not be chosen, such as one another project's Metro is serving.
  busyPorts: Set<number> = new Set(),
): Promise<PairingPlan> {
  const existing = await readJson(join(project.root, PAIRING_FILE));
  return planFromExisting(project, existing, endpoint, takenPorts, busyPorts);
}

// The same decision for a file content the caller already read (or chose to ignore).
export async function planFromExisting(
  project: Project,
  existing: PairingJson | undefined,
  endpoint: string,
  takenPorts: Set<number>,
  busyPorts: Set<number>,
): Promise<PairingPlan> {
  const foreign = typeof existing?.projectId === 'string' && existing.projectId !== project.id;
  if (foreign) return { setup: undefined, appId: undefined, metroPort: undefined };
  const previousApp = typeof existing?.app?.id === 'string' ? existing.app.id : undefined;
  const appId =
    previousApp && previousApp !== PLACEHOLDER_APP && APP_ID.test(previousApp)
      ? previousApp
      : await detectAppId(project.root);
  const savedPort = typeof existing?.metro?.port === 'number' ? existing.metro.port : undefined;
  const metroPort = await chooseMetroPort(
    savedPort && !busyPorts.has(savedPort) ? savedPort : undefined,
    busyPorts.size ? [] : project.metroEndpoints,
    new Set([...takenPorts, ...busyPorts]),
  );
  const setup = buildBkbConfig({
    projectId: project.id,
    token: project.token,
    appId: appId ?? PLACEHOLDER_APP,
    appName: typeof existing?.app?.name === 'string' ? existing.app.name : project.name,
    metroPort,
    endpoint,
  });
  return { setup, appId, metroPort };
}

export async function savePairingSetup(root: string, setup: BkbConfigFile): Promise<void> {
  const path = join(root, PAIRING_FILE);
  await writeFile(path, JSON.stringify(setup, null, 2) + '\n', { mode: 0o600 });
  await chmod(path, 0o600);
}

// Writes the development pairing file when it is missing or already belongs to this project.
export async function writePairingFile(
  project: Project,
  endpoint: string,
  takenPorts: Set<number> = new Set(),
  busyPorts: Set<number> = new Set(),
): Promise<PairingFileState> {
  const migrated = await migrateLegacyFile(project.root);
  const plan = await planPairingFile(project, endpoint, takenPorts, busyPorts);
  if (!plan.setup) return pairingState(project, 'foreign', undefined, undefined, migrated);
  await savePairingSetup(project.root, plan.setup);
  return pairingState(
    project,
    plan.appId ? 'current' : 'needs-app-id',
    plan.appId,
    plan.metroPort,
    migrated,
  );
}

// A file this project owns that an SDK on the current listener could not use: the earlier
// shape (`enabled`, `connection.token`), another token, or an endpoint that is not the one the
// listener would write (none on the default port).
function isOutdated(existing: PairingJson, project: Project, endpoint: string): boolean {
  if ('enabled' in existing || existing.connection?.token !== undefined) return true;
  if (existing.token !== project.token) return true;
  const expected = endpoint === DEFAULT_SDK_ENDPOINT ? undefined : endpoint;
  return existing.connection?.endpoint !== expected;
}

export async function readPairingState(
  project: Project,
  endpoint: string,
): Promise<PairingFileState> {
  const migrated = await migrateLegacyFile(project.root);
  const existing = await readJson(join(project.root, PAIRING_FILE));
  if (!existing) return pairingState(project, 'missing', undefined, undefined, migrated);
  if (existing.projectId !== project.id)
    return pairingState(project, 'foreign', undefined, undefined, migrated);
  const appId = typeof existing.app?.id === 'string' ? existing.app.id : undefined;
  const port = typeof existing.metro?.port === 'number' ? existing.metro.port : undefined;
  const status = isOutdated(existing, project, endpoint)
    ? 'outdated'
    : appId && appId !== PLACEHOLDER_APP
      ? 'current'
      : 'needs-app-id';
  return pairingState(project, status, appId, port, migrated);
}

// Points the pairing file at the application ID installed on the device (a build variant such
// as `.staging`), keeping every other field. A file paired with another project is left alone.
export async function setPairingAppId(
  project: Project,
  appId: string,
  endpoint: string,
): Promise<PairingFileState> {
  const path = join(project.root, PAIRING_FILE);
  const existing = (await readJson(path)) as (PairingJson & Record<string, unknown>) | undefined;
  if (!existing || existing.projectId !== project.id) return readPairingState(project, endpoint);
  const next = { ...existing, app: { ...(existing.app ?? {}), id: appId } };
  await writeFile(path, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  await chmod(path, 0o600);
  return readPairingState(project, endpoint);
}

// Drops the reserved Metro port (`metro.port`) and keeps every other field. A file paired with
// another project is left alone.
export async function releasePairingPort(
  project: Project,
  endpoint: string,
): Promise<PairingFileState> {
  const path = join(project.root, PAIRING_FILE);
  const existing = (await readJson(path)) as (PairingJson & Record<string, unknown>) | undefined;
  if (!existing || existing.projectId !== project.id) return readPairingState(project, endpoint);
  const next: Record<string, unknown> = { ...existing };
  delete next.metro;
  await writeFile(path, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  await chmod(path, 0o600);
  return readPairingState(project, endpoint);
}

export async function ignorePairingFile(project: Project): Promise<void> {
  await ensureGitignored(project.root, PAIRING_FILE);
}

async function pairingState(
  project: Project,
  status: PairingFileState['status'],
  appId: string | undefined,
  metroPort: number | undefined,
  migrated = false,
): Promise<PairingFileState> {
  const ignored = await gitIgnored(project.root, PAIRING_FILE);
  const tracked = await gitTracked(project.root, PAIRING_FILE);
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

export interface PairingJson {
  projectId?: unknown;
  token?: unknown;
  connection?: { token?: unknown; endpoint?: unknown };
  app?: { id?: unknown; name?: unknown };
  metro?: { port?: unknown };
}

async function readJson(path: string): Promise<PairingJson | undefined> {
  const value = await readJsonFile(path);
  return value && typeof value === 'object' ? value : undefined;
}
