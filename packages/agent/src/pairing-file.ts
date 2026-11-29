import { createHash } from 'node:crypto';
import { chmod, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BkbConfigFile, ProjectSettingsInput } from '@bkb/protocol/bkb-config';
import type { PairingFileState, Project } from '@bkb/protocol/models';
import {
  APP_ID_PATTERN as APP_ID,
  PAIRING_FILE,
  PLACEHOLDER_APP_ID as PLACEHOLDER_APP,
  APP_VARIANT_PATTERN,
  CONFIG_SCHEMA_URL,
  CONFIG_VERSION,
  DEFAULT_ANDROID_VARIANT,
  DEFAULT_IOS_CONFIGURATION,
  buildBkbConfig,
} from '@bkb/protocol/bkb-config';
import { detectAppIds, detectIosScheme } from './app-id';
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
  // An application ID found for any platform (not the placeholder); undefined when none.
  appId: string | undefined;
  // The Metro port in use, and whose it is: BKB's own choice (kept in its data, never written
  // to the file) or an override the file names.
  metroPort: number | undefined;
  metroPortSource: 'bkb' | 'file';
}

// Decides what the pairing file should hold without writing it: a missing file, or one that
// already belongs to this project (an older shape is rewritten, the developer's values and
// saved Metro port are kept). A file paired with another project yields no setup.
export async function planPairingFile(
  project: Project,
  takenPorts: Set<number> = new Set(),
  // Ports that must not be chosen, such as one another project's Metro is serving.
  busyPorts: Set<number> = new Set(),
): Promise<PairingPlan> {
  const existing = await readJson(join(project.root, PAIRING_FILE));
  return planFromExisting(project, existing, takenPorts, busyPorts);
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;

function realId(value: unknown): string | undefined {
  return typeof value === 'string' && value !== PLACEHOLDER_APP && APP_ID.test(value)
    ? value
    : undefined;
}

function savedName(value: unknown, fallback: string): string {
  const name = text(value);
  return name && name.length <= 256 ? name : fallback;
}

// The same decision for a file content the caller already read (or chose to ignore).
export async function planFromExisting(
  project: Project,
  raw: PairingJson | undefined,
  takenPorts: Set<number>,
  busyPorts: Set<number>,
): Promise<PairingPlan> {
  const existing = raw && toFormat2(raw);
  const foreign = typeof existing?.projectId === 'string' && existing.projectId !== project.id;
  if (foreign)
    return { setup: undefined, appId: undefined, metroPort: undefined, metroPortSource: 'bkb' };
  const detected = await detectAppIds(project.root);
  const androidId = realId(existing?.android?.id) ?? detected.android;
  const iosId = realId(existing?.ios?.id) ?? detected.ios;
  const { override, saved } = portsOf(raw, existing, project);
  const savedPort = override ?? saved;
  const metroPort = await chooseMetroPort(
    savedPort && !busyPorts.has(savedPort) ? savedPort : undefined,
    busyPorts.size ? [] : project.metroEndpoints,
    new Set([...takenPorts, ...busyPorts]),
  );
  const none = !androidId && !iosId;
  const scheme = text(existing?.ios?.scheme) ?? (await detectIosScheme(project.root));
  const setup = buildBkbConfig({
    projectId: project.id,
    name: savedName(existing?.name, project.name),
    android:
      androidId || none
        ? { id: androidId ?? PLACEHOLDER_APP, variant: savedVariant(existing?.android?.variant) }
        : undefined,
    ios:
      iosId || none
        ? {
            id: iosId ?? PLACEHOLDER_APP,
            scheme,
            configuration: savedConfiguration(existing?.ios?.configuration),
          }
        : undefined,
    env: savedEnvironment(existing?.env),
    preflight: savedPreflight(existing?.preflight),
    // Only what the developer put in the file: BKB keeps its own port and address in its data.
    metroPort: override === undefined ? undefined : metroPort,
    endpoint: raw && !isOutdated(raw) ? text(existing?.connection?.endpoint) : undefined,
  });
  return {
    setup,
    appId: androidId ?? iosId,
    metroPort,
    metroPortSource: override === undefined ? 'bkb' : 'file',
  };
}

// What the owner approves: the exact commands, in order.
export function hashSteps(steps: string[]): string {
  return createHash('sha256').update(JSON.stringify(steps)).digest('hex');
}

// The variant a file names (a Gradle variant such as `stagingDebug`), else the default.
function savedVariant(value: unknown): string {
  return typeof value === 'string' && APP_VARIANT_PATTERN.test(value)
    ? value
    : DEFAULT_ANDROID_VARIANT;
}

function savedConfiguration(value: unknown): string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64
    ? value
    : DEFAULT_IOS_CONFIGURATION;
}

function savedEnvironment(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] =>
      /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(entry[0]) && typeof entry[1] === 'string',
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function savedPreflight(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const steps = value.filter((step): step is string => typeof step === 'string' && !!step.trim());
  return steps.length ? steps.slice(0, 8) : undefined;
}

// The file in format 2. Format 1 held one `app` block for both platforms: its ID goes to each
// platform that has none of its own, its variant to Android, its name to the top level.
function toFormat2(file: PairingJson): PairingJson {
  const { app, ...rest } = file;
  if (!app) return file;
  const id = app.id;
  return {
    ...rest,
    name: rest.name ?? app.name,
    android: { ...(id === undefined ? {} : { id }), variant: app.variant, ...rest.android },
    ios: { ...(id === undefined ? {} : { id }), ...rest.ios },
  };
}

export async function savePairingSetup(root: string, setup: BkbConfigFile): Promise<void> {
  const path = join(root, PAIRING_FILE);
  await writeFile(path, JSON.stringify(setup, null, 2) + '\n', { mode: 0o600 });
  await chmod(path, 0o600);
}

// Writes the development pairing file when it is missing or already belongs to this project.
export async function writePairingFile(
  project: Project,
  takenPorts: Set<number> = new Set(),
  busyPorts: Set<number> = new Set(),
): Promise<PairingFileState> {
  const migrated = await migrateLegacyFile(project.root);
  // A file that cannot be read is the developer's to fix: it is never written over.
  const file = await readConfigFile(join(project.root, PAIRING_FILE));
  if (file.kind === 'invalid') return invalidState(project, file.problem, migrated);
  const plan = await planPairingFile(project, takenPorts, busyPorts);
  if (!plan.setup) return pairingState(project, 'foreign', {}, migrated);
  await savePairingSetup(project.root, plan.setup);
  return pairingState(
    project,
    plan.appId ? 'current' : 'needs-app-id',
    {
      name: plan.setup.name,
      ...platformsOf(plan.setup),
      ...filledOf(plan.setup, plan.setup),
      metroPort: plan.metroPort,
      metroPortSource: plan.metroPortSource,
    },
    migrated,
  );
}

// The Metro port a file may name. In a file BKB still writes today it is the developer's override.
// In an earlier shape (format 1 kept BKB's own choice there) it is BKB's saved port, which then
// moves to BKB's data, and the rewrite drops it.
function portsOf(
  raw: PairingJson | undefined,
  existing: PairingJson | undefined,
  project: Project,
): { override: number | undefined; saved: number | undefined } {
  const inFile = typeof existing?.metro?.port === 'number' ? existing.metro.port : undefined;
  if (raw && isOutdated(raw)) return { override: undefined, saved: project.metroPort ?? inFile };
  return { override: inFile, saved: project.metroPort };
}

// A file this project owns in a shape BKB no longer writes: format 1's `app` block, the first
// versions' `enabled` and `connection.token`, or a `token` (BKB keeps the token in its data, so
// a rewrite drops it).
function isOutdated(existing: PairingJson): boolean {
  if ('enabled' in existing || existing.connection?.token !== undefined) return true;
  if (existing.app !== undefined || existing.token !== undefined) return true;
  return typeof existing.version === 'number' && existing.version < CONFIG_VERSION;
}

// The environment, preflight commands and address override the file holds. A file in an earlier
// shape holds none of them.
function filledOf(
  raw: PairingJson,
  existing: PairingJson,
): Pick<PairingFound, 'env' | 'preflight' | 'connectionEndpoint'> {
  const env = savedEnvironment(existing.env);
  const preflight = savedPreflight(existing.preflight);
  const endpoint = isOutdated(raw) ? undefined : text(existing.connection?.endpoint);
  return {
    ...(env ? { env } : {}),
    ...(preflight ? { preflight } : {}),
    ...(endpoint ? { connectionEndpoint: endpoint } : {}),
  };
}

function platformsOf(file: PairingJson): Pick<PairingFound, 'android' | 'ios'> {
  const android = file.android;
  const ios = file.ios;
  const androidId = text(android?.id);
  const iosId = text(ios?.id);
  const scheme = text(ios?.scheme);
  return {
    ...(androidId ? { android: { id: androidId, variant: savedVariant(android?.variant) } } : {}),
    ...(iosId
      ? {
          ios: {
            id: iosId,
            ...(scheme ? { scheme } : {}),
            configuration: savedConfiguration(ios?.configuration),
          },
        }
      : {}),
  };
}

export async function readPairingState(project: Project): Promise<PairingFileState> {
  const migrated = await migrateLegacyFile(project.root);
  const file = await readConfigFile(join(project.root, PAIRING_FILE));
  if (file.kind === 'invalid') return invalidState(project, file.problem, migrated);
  if (file.kind === 'missing') return pairingState(project, 'missing', {}, migrated);
  return stateOfJson(project, file.value, migrated);
}

// The state a file content describes: what readPairingState reports for it, and what BKB uses
// from the last approved copy of a file after the owner rejects a change.
export function stateOfJson(
  project: Project,
  raw: PairingJson,
  migrated = false,
): PairingFileState {
  if (raw.projectId !== project.id) return pairingState(project, 'foreign', {}, migrated);
  const existing = toFormat2(raw);
  const { override, saved } = portsOf(raw, existing, project);
  const found: PairingFound = {
    name: text(existing.name),
    ...platformsOf(existing),
    ...filledOf(raw, existing),
    metroPort: override ?? saved,
    metroPortSource: override === undefined ? 'bkb' : 'file',
  };
  const status = isOutdated(raw)
    ? 'outdated'
    : realId(existing.android?.id) || realId(existing.ios?.id)
      ? 'current'
      : 'needs-app-id';
  return pairingState(project, status, found, migrated);
}

function invalidState(project: Project, problem: string, migrated: boolean): PairingFileState {
  return { ...pairingState(project, 'invalid', {}, migrated), problem };
}

// Changes the build settings of one or both platforms (for example the application ID of the
// `.staging` build installed on the device) and keeps every other field. A file in an earlier
// format is rewritten in format 2. A file paired with another project is left alone.
export async function setPairingApp(
  project: Project,
  patch: {
    android?: { id?: string; variant?: string };
    ios?: { id?: string; scheme?: string; configuration?: string };
  },
): Promise<PairingFileState> {
  const path = join(project.root, PAIRING_FILE);
  const raw = await readJson(path);
  if (!raw || raw.projectId !== project.id) return readPairingState(project);
  const base = toFormat2(raw);
  const next = {
    ...base,
    $schema: CONFIG_SCHEMA_URL,
    version: CONFIG_VERSION,
    ...(patch.android && (base.android || patch.android.id)
      ? { android: { ...base.android, ...patch.android } }
      : {}),
    // An iOS setting never creates an iOS block: it needs its own application ID.
    ...(patch.ios && base.ios ? { ios: { ...base.ios, ...patch.ios } } : {}),
  };
  await writeFile(path, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  await chmod(path, 0o600);
  return readPairingState(project);
}

// Saves what Setup edits into the file: the file keeps its other fields, and is written in
// format 2 like any rewrite. A file paired with another project is left alone.
export async function savePairingSettings(
  project: Project,
  settings: ProjectSettingsInput,
): Promise<PairingFileState> {
  const raw = await readJson(join(project.root, PAIRING_FILE));
  if (!raw || raw.projectId !== project.id) return readPairingState(project);
  const base = toFormat2(raw);
  const merged: PairingJson = {
    ...base,
    version: CONFIG_VERSION,
    name: settings.name,
    android: { ...base.android, ...settings.android },
    ios: { ...base.ios, ...settings.ios },
    env: settings.env,
    preflight: settings.preflight,
  };
  // A file in an earlier shape had BKB's own port and address: only what Setup passes stays.
  delete merged.metro;
  delete merged.connection;
  if (settings.metroPort !== undefined) merged.metro = { port: settings.metroPort };
  if (settings.endpoint !== undefined) merged.connection = { endpoint: settings.endpoint };
  delete merged.token;
  const plan = await planFromExisting(project, merged, new Set(), new Set());
  if (plan.setup) await savePairingSetup(project.root, plan.setup);
  return readPairingState(project);
}

// Drops the reserved Metro port (`metro.port`) and keeps every other field. A file paired with
// another project is left alone.
export async function releasePairingPort(project: Project): Promise<PairingFileState> {
  const path = join(project.root, PAIRING_FILE);
  const existing = (await readJson(path)) as (PairingJson & Record<string, unknown>) | undefined;
  if (!existing || existing.projectId !== project.id) return readPairingState(project);
  const next: Record<string, unknown> = { ...existing };
  delete next.metro;
  await writeFile(path, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  await chmod(path, 0o600);
  return readPairingState(project);
}

type PairingFound = Pick<
  PairingFileState,
  | 'name'
  | 'android'
  | 'ios'
  | 'metroPort'
  | 'metroPortSource'
  | 'env'
  | 'preflight'
  | 'connectionEndpoint'
>;

function pairingState(
  project: Project,
  status: PairingFileState['status'],
  found: PairingFound,
  migrated = false,
): PairingFileState {
  const { name, android, ios, metroPort, metroPortSource } = found;
  const { env, preflight, connectionEndpoint } = found;
  return {
    workspaceId: project.workspaceId,
    status,
    ...(name ? { name } : {}),
    ...(android ? { android } : {}),
    ...(ios ? { ios } : {}),
    ...(metroPort ? { metroPort, metroPortSource: metroPortSource ?? 'bkb' } : {}),
    ...(env ? { env } : {}),
    ...(preflight ? { preflight } : {}),
    ...(connectionEndpoint ? { connectionEndpoint } : {}),
    ...(migrated ? { migrated } : {}),
  };
}

// What `bkb.config.json` may hold, in format 2 or in format 1 (`app`).
export interface PairingJson {
  version?: unknown;
  projectId?: unknown;
  name?: unknown;
  android?: { id?: unknown; variant?: unknown };
  ios?: { id?: unknown; scheme?: unknown; configuration?: unknown };
  env?: unknown;
  preflight?: unknown;
  token?: unknown;
  connection?: { token?: unknown; endpoint?: unknown };
  app?: { id?: unknown; name?: unknown; variant?: unknown };
  metro?: { port?: unknown };
}

export const INVALID_CONFIG = `${PAIRING_FILE} is invalid`;

export type ConfigFile =
  { kind: 'missing' } | { kind: 'invalid'; problem: string } | { kind: 'ok'; value: PairingJson };

// "bkb.config.json is invalid · line 3: Unexpected token }": the line the parser stopped at
// when it says where (newer Node versions also give the line).
export function invalidConfig(content: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const at = /position (\d+)/.exec(message);
  const line =
    /line (\d+)/.exec(message)?.[1] ??
    (at ? content.slice(0, Number(at[1])).split('\n').length : 1);
  const reason = message
    .replace(/ in JSON at position.*$/, '')
    .replace(/ \(line \d+ column \d+\)$/, '');
  return `${INVALID_CONFIG} · line ${line}: ${reason}`;
}

// The file, told apart from one that is missing: a file that exists but is not a JSON object
// is invalid, and BKB never treats it as absent.
export async function readConfigFile(path: string): Promise<ConfigFile> {
  let content: string;
  try {
    content = await readFile(path, 'utf8');
  } catch {
    return { kind: 'missing' };
  }
  try {
    const value: unknown = JSON.parse(content);
    if (value && typeof value === 'object' && !Array.isArray(value)) return { kind: 'ok', value };
    return { kind: 'invalid', problem: `${INVALID_CONFIG} · line 1: expected a JSON object` };
  } catch (error) {
    return { kind: 'invalid', problem: invalidConfig(content, error) };
  }
}

async function readJson(path: string): Promise<PairingJson | undefined> {
  const value = await readJsonFile(path);
  return value && typeof value === 'object' ? value : undefined;
}
