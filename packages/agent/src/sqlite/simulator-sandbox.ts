import { watch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import { copyFile, open, readdir, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { simulatorId } from '../native/simulator';
import { NATIVE_APP_ID } from '../native/platform';
import type { RunNative } from '../native/types';
import { isCompanionFile } from './header';
import type { FileStamp, SandboxEntry, SandboxSource } from './copy';

// An iOS Simulator app's data container, read straight from the Mac's disk. Changes are watched
// in the folders that hold a database; a watch that cannot start falls back to polling.

const MAX_DEPTH = 6;
const LISTED_FILES = 256;
const WATCH_SETTLE_MS = 150;
const FALLBACK_POLL_MS = 1000;

async function firstBytes(path: string): Promise<Uint8Array> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(16);
    const { bytesRead } = await handle.read(buffer, 0, 16, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

// Files under `root`, depth first, without the companions of a database, at most LISTED_FILES.
export async function walkContainer(root: string): Promise<string[]> {
  const found: string[] = [];
  const visit = async (directory: string, depth: number): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (found.length >= LISTED_FILES) return;
      const path = join(directory, entry.name);
      if (entry.isDirectory() && depth < MAX_DEPTH) await visit(path, depth + 1);
      else if (entry.isFile() && !isCompanionFile(entry.name)) found.push(path);
    }
  };
  await visit(root, 0);
  return found;
}

async function entryOf(root: string, path: string): Promise<SandboxEntry[]> {
  try {
    const [info, head] = await Promise.all([stat(path), firstBytes(path)]);
    return [{ path: relative(root, path), bytes: info.size, head }];
  } catch {
    return [];
  }
}

function watchFolders(folders: string[], check: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    clearTimeout(timer);
    timer = setTimeout(check, WATCH_SETTLE_MS);
  };
  const watchers: FSWatcher[] = [];
  // A watched folder that disappears (app data cleared, app removed) emits `error`; unhandled,
  // it would stop the agent. The watcher closes and the session's next listing catches up.
  const watchFolder = (folder: string): FSWatcher => {
    const watcher = watch(folder, { persistent: false }, settle);
    watcher.on('error', () => {
      watcher.close();
      settle();
    });
    return watcher;
  };
  try {
    for (const folder of folders) watchers.push(watchFolder(folder));
  } catch {
    for (const watcher of watchers) watcher.close();
    const poll = setInterval(check, FALLBACK_POLL_MS);
    poll.unref();
    return () => clearInterval(poll);
  }
  return () => {
    clearTimeout(timer);
    for (const watcher of watchers) watcher.close();
  };
}

export function containerSandbox(root: string): SandboxSource {
  const inside = (path: string) => join(root, path);
  return {
    place: "the app's data container on the Simulator",
    list: async () =>
      (await Promise.all((await walkContainer(root)).map((path) => entryOf(root, path)))).flat(),
    stamps: async (paths) => {
      const stamps = new Map<string, FileStamp>();
      for (const path of paths) {
        const info = await stat(inside(path)).catch(() => null);
        stamps.set(path, info ? { bytes: info.size, modified: info.mtimeMs } : null);
      }
      return stamps;
    },
    copy: (path, destination) => copyFile(inside(path), destination),
    watch: (paths, check) =>
      watchFolders([...new Set(paths.map((path) => dirname(inside(path))))], check),
  };
}

export async function simulatorSandbox(
  deviceId: string,
  appId: string,
  run: RunNative,
): Promise<SandboxSource> {
  const serial = simulatorId(deviceId);
  if (!NATIVE_APP_ID.test(appId)) throw new Error('The application ID is not a bundle ID.');
  const root = (await run('xcrun', ['simctl', 'get_app_container', serial, appId, 'data'])).trim();
  if (!isAbsolute(root)) throw new Error('The Simulator did not name the app data container.');
  return containerSandbox(root);
}
