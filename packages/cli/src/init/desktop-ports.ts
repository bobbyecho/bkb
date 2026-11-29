import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { readJsonFile } from '../../../agent/src/json-file';

interface SavedProject {
  root: string;
  metroEndpoints: string[];
  // The port BKB chose for the project, kept in its data.
  metroPort: number | undefined;
}

export function appDataFolders(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  home: string,
): string[] {
  if (env.BKB_DATA_DIR) return [env.BKB_DATA_DIR];
  // A development build of the desktop app is still named "Electron".
  const names = ['BKB', 'Electron'];
  if (platform === 'darwin')
    return names.map((name) => join(home, 'Library', 'Application Support', name));
  if (platform === 'win32')
    return names.map((name) => join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), name));
  return names.map((name) => join(env.XDG_CONFIG_HOME ?? join(home, '.config'), name));
}

function savedProjects(value: unknown): SavedProject[] {
  if (!Array.isArray(value)) return [];
  const projects: SavedProject[] = [];
  for (const row of value as unknown[]) {
    const entry = row as { root?: unknown; metroEndpoints?: unknown; metroPort?: unknown } | null;
    if (typeof entry?.root !== 'string') continue;
    const endpoints = Array.isArray(entry.metroEndpoints)
      ? (entry.metroEndpoints as unknown[]).filter(
          (item): item is string => typeof item === 'string',
        )
      : [];
    const metroPort = typeof entry.metroPort === 'number' ? entry.metroPort : undefined;
    projects.push({ root: entry.root, metroEndpoints: endpoints, metroPort });
  }
  return projects;
}

function loopbackPort(endpoint: string): number | undefined {
  try {
    const url = new URL(endpoint);
    const port = Number(url.port);
    return ['127.0.0.1', 'localhost'].includes(url.hostname) && port > 0 ? port : undefined;
  } catch {
    return undefined;
  }
}

async function configuredPort(root: string): Promise<number | undefined> {
  const file = (await readJsonFile(join(root, 'bkb.config.json'))) as
    { metro?: { port?: unknown } } | undefined;
  return typeof file?.metro?.port === 'number' ? file.metro.port : undefined;
}

// Metro ports that the desktop app's other projects hold, read from its saved project list
// and each project's bkb.config.json. Read-only: nothing in the app's data is written. When
// the app's data is missing the set is empty and only listening ports are checked.
export async function reservedMetroPorts(
  selfRoot: string,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  home: string,
): Promise<Set<number>> {
  const ports = new Set<number>();
  for (const folder of appDataFolders(env, platform, home)) {
    const projects = savedProjects(await readJsonFile(join(folder, 'projects.json')));
    if (!projects.length) continue;
    for (const project of projects) {
      const root = await realpath(project.root).catch(() => project.root);
      if (root === selfRoot) continue;
      const saved = await configuredPort(project.root);
      if (saved) ports.add(saved);
      if (project.metroPort) ports.add(project.metroPort);
      for (const endpoint of project.metroEndpoints) {
        const port = loopbackPort(endpoint);
        if (port) ports.add(port);
      }
    }
    break;
  }
  return ports;
}

// The folder the command-line tool leaves registration requests in: `BKB_DATA_DIR`, else the
// installed app's own data folder (a development build of the app sets `BKB_DATA_DIR` too).
export function registrationFolder(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  home: string,
): string {
  return appDataFolders(env, platform, home)[0] ?? join(home, '.bkb');
}

// The project folders the desktop app already holds, read from its saved project list.
export async function registeredRoots(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  home: string,
): Promise<string[]> {
  const roots: string[] = [];
  for (const folder of appDataFolders(env, platform, home)) {
    for (const project of savedProjects(await readJsonFile(join(folder, 'projects.json'))))
      roots.push(await realpath(project.root).catch(() => project.root));
  }
  return roots;
}
