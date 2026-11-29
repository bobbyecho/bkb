import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

// A request to register a project folder in BKB, left in BKB's data folder by the command-line
// tool (`bkb import`, `bkb init`). The app owns projects.json and rewrites it from memory, so
// the tool never writes it; the app reads these requests when it starts and while it runs.
// The command-line tool bundles this module: keep it free of APIs newer than Node 14.
export const REGISTRATIONS_FOLDER = 'registrations';

export interface RegistrationRequest {
  // The project folder.
  root: string;
  // The token an earlier file held, so an app already paired stays paired; BKB makes a new one
  // when there is none.
  token?: string | undefined;
}

const TOKEN = /^[A-Za-z0-9_-]{32,256}$/;

export function parseRegistration(value: unknown): RegistrationRequest | undefined {
  const row = value as { root?: unknown; token?: unknown } | null;
  if (typeof row?.root !== 'string' || !isAbsolute(row.root) || row.root.length > 4096)
    return undefined;
  const token = typeof row.token === 'string' && TOKEN.test(row.token) ? row.token : undefined;
  return { root: row.root, ...(token ? { token } : {}) };
}

// Leaves the request where the app will find it. Written whole, then renamed, so the app never
// reads half a file.
export async function requestRegistration(
  dataFolder: string,
  request: RegistrationRequest,
): Promise<void> {
  const folder = join(dataFolder, REGISTRATIONS_FOLDER);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const path = join(folder, `${randomUUID()}.json`);
  await writeFile(`${path}.tmp`, JSON.stringify(request), { mode: 0o600 });
  await rename(`${path}.tmp`, path);
}

export interface PendingRegistration {
  file: string;
  // Undefined when the file is not a valid request.
  request: RegistrationRequest | undefined;
}

export async function pendingRegistrations(dataFolder: string): Promise<PendingRegistration[]> {
  const folder = join(dataFolder, REGISTRATIONS_FOLDER);
  const names = await readdir(folder).catch(() => [] as string[]);
  const pending: PendingRegistration[] = [];
  for (const name of names.filter((entry) => entry.endsWith('.json'))) {
    const file = join(folder, name);
    const text = await readFile(file, 'utf8').catch(() => undefined);
    if (text === undefined) continue;
    let request: RegistrationRequest | undefined;
    try {
      request = parseRegistration(JSON.parse(text));
    } catch {
      request = undefined;
    }
    pending.push({ file, request });
  }
  return pending;
}

export async function dropRegistration(file: string): Promise<void> {
  await unlink(file).catch(() => undefined);
}
