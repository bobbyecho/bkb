import { rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';

// Copying a database out of an app's sandbox while the app may be writing to it. The database,
// its write-ahead log and its shared memory are copied together; the sizes and modification
// times of the database and its log must be the same before and after, else the copy is retried.

export const COPY_ATTEMPTS = 3;

// Size and modification time of one file; null when it does not exist.
export type FileStamp = { bytes: number; modified: number } | null;

// One file found in the sandbox, with its first 16 bytes.
export interface SandboxEntry {
  path: string;
  bytes: number;
  head: Uint8Array;
}

// Where the files come from: `adb run-as` on Android, the data container on the Simulator.
export interface SandboxSource {
  // A short sentence naming where the files are, for the "nothing found" state.
  readonly place: string;
  list(): Promise<SandboxEntry[]>;
  stamps(paths: string[]): Promise<Map<string, FileStamp>>;
  copy(path: string, destination: string): Promise<void>;
  // Calls `check` when the files may have changed: polled on Android, watched on the Simulator.
  watch(paths: string[], check: () => void): () => void;
}

export function companions(path: string): { wal: string; shm: string } {
  return { wal: path + '-wal', shm: path + '-shm' };
}

// What the copy is compared by: the database and its log, never the shared memory, which the
// app changes on every read.
export function signatureOf(stamps: Map<string, FileStamp>, path: string): string {
  return JSON.stringify([stamps.get(path) ?? null, stamps.get(companions(path).wal) ?? null]);
}

async function copyIfPresent(
  source: SandboxSource,
  path: string,
  stamp: FileStamp | undefined,
  destination: string,
): Promise<void> {
  if (stamp) await source.copy(path, destination);
}

async function copyOnce(
  source: SandboxSource,
  path: string,
  destination: string,
): Promise<Map<string, FileStamp>> {
  const { wal, shm } = companions(path);
  const before = await source.stamps([path, wal, shm]);
  const main = before.get(path);
  if (!main) throw new Error('The file is no longer in the app sandbox.');
  await removeCopy(destination);
  await source.copy(path, destination);
  await copyIfPresent(source, wal, before.get(wal), destination + '-wal');
  await copyIfPresent(source, shm, before.get(shm), destination + '-shm');
  const copied = await stat(destination);
  if (copied.size !== main.bytes) throw new ChangedWhileCopying();
  const after = await source.stamps([path, wal]);
  if (signatureOf(before, path) !== signatureOf(after, path)) throw new ChangedWhileCopying();
  return after;
}

class ChangedWhileCopying extends Error {
  constructor() {
    super('The database changed while it was copied.');
  }
}

// Copies `path` with its companions to `destination`, up to COPY_ATTEMPTS times, and returns
// the signature the copy was taken at and the database's size.
export async function copyDatabase(
  source: SandboxSource,
  path: string,
  destination: string,
): Promise<{ signature: string; bytes: number }> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const stamps = await copyOnce(source, path, destination);
      return { signature: signatureOf(stamps, path), bytes: stamps.get(path)?.bytes ?? 0 };
    } catch (error) {
      if (!(error instanceof ChangedWhileCopying) || attempt >= COPY_ATTEMPTS) {
        await removeCopy(destination);
        if (error instanceof ChangedWhileCopying)
          throw new Error(`The app kept writing while ${basename(path)} was copied.`, {
            cause: error,
          });
        throw error;
      }
    }
  }
}

export async function removeCopy(destination: string): Promise<void> {
  await Promise.all(
    ['', '-wal', '-shm'].map((suffix) => rm(destination + suffix, { force: true })),
  );
}

export function copyPathFor(directory: string, fileId: string): string {
  return join(directory, fileId + '.db');
}
