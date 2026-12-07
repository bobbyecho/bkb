import { createHash } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { basename } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { SQLITE_FILE_LIMIT } from '@bkb/protocol';
import type { SqliteFile, SqliteFilesState, SqliteResult } from '@bkb/protocol';
import { companions, copyDatabase, copyPathFor, signatureOf } from './copy';
import type { SandboxEntry, SandboxSource } from './copy';
import { hasSqliteHeader, isLibraryDatabase, looksLikeDatabase } from './header';
import { openCopy } from './read';

// The database files of one app while its SQLite tool is open: found in the sandbox, copied into
// an agent-owned folder and copied again when they change. Reads run on the copies only.

// The sandbox is listed again this often, so a database the app creates later shows up.
export const RELIST_MS = 5000;
const REASON_CHARACTERS = 256;
const NO_HEADER =
  'This file is named like a database but has no SQLite header. It may be encrypted or not SQLite.';

interface Tracked {
  file: SqliteFile;
  header: boolean;
  signature: string | null;
}

export function fileIdOf(path: string): string {
  return createHash('sha256').update(path).digest('hex').slice(0, 24);
}

export function reasonFor(error: unknown): string {
  const message = error instanceof Error ? error.message : 'The files could not be read.';
  if (/not debuggable/i.test(message))
    return 'This build is not debuggable, so BKB cannot read its files. Run a debug build.';
  if (/unknown package|is unknown|No such file|not installed/i.test(message))
    return 'BKB could not find this app on the device.';
  return message.slice(0, REASON_CHARACTERS);
}

// The files worth listing: those with the SQLite header, and those named like a database, but not
// the databases Android libraries keep for themselves.
export function candidatesOf(entries: SandboxEntry[]): Array<SandboxEntry & { header: boolean }> {
  return entries
    .filter((entry) => !isLibraryDatabase(basename(entry.path)))
    .map((entry) => ({ ...entry, header: hasSqliteHeader(entry.head) }))
    .filter((entry) => entry.header || looksLikeDatabase(basename(entry.path)))
    .slice(0, SQLITE_FILE_LIMIT);
}

export class SqliteFileSession {
  private readonly files = new Map<string, Tracked>();
  private status: SqliteFilesState['status'] = 'listing';
  private reason: string | null = null;
  private source: SandboxSource | undefined;
  private stopWatching: (() => void) | undefined;
  private relist: ReturnType<typeof setInterval> | undefined;
  private busy = false;
  private stopped = false;

  constructor(
    private readonly targetId: string,
    private readonly sandbox: () => Promise<SandboxSource>,
    private readonly directory: string,
    private readonly changed: () => void,
  ) {}

  async start(): Promise<void> {
    await this.attempt();
    if (this.stopped) return;
    // Lists again on a timer; it also retries a sandbox that failed to open (adb busy, the
    // emulator still starting), so one bad moment does not leave the tool unavailable.
    this.relist = setInterval(() => void this.guarded(() => this.attempt()), RELIST_MS);
    this.relist.unref();
  }

  private async attempt(): Promise<void> {
    try {
      this.source ??= await this.sandbox();
      // The watch can end while the sandbox opens (StrictMode mounts the tool twice in
      // development); a stopped session must not create its folder again.
      if (this.stopped) return;
      await mkdir(this.directory, { recursive: true });
      await this.sync();
    } catch (error) {
      // A failed listing after a good one keeps the last copies; the next one tries again.
      if (this.stopped || this.status === 'ready') return;
      const reason = reasonFor(error);
      if (this.status === 'unavailable' && this.reason === reason) return;
      this.status = 'unavailable';
      this.reason = reason;
      this.changed();
    }
  }

  state(): SqliteFilesState {
    return {
      targetId: this.targetId,
      status: this.status,
      reason: this.reason,
      files: [...this.files.values()].map((tracked) => tracked.file),
    };
  }

  read(fileId: string, reader: (db: DatabaseSync) => SqliteResult): SqliteResult {
    const tracked = this.files.get(fileId);
    if (!tracked) return { outcome: 'refused', reason: 'That database is no longer listed.' };
    if (!tracked.file.readable)
      return { outcome: 'refused', reason: tracked.file.reason ?? 'This file cannot be read.' };
    let db: DatabaseSync | undefined;
    try {
      db = openCopy(copyPathFor(this.directory, fileId));
      return reader(db);
    } catch (error) {
      return { outcome: 'refused', reason: reasonFor(error) };
    } finally {
      db?.close();
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.stopWatching?.();
    clearInterval(this.relist);
    this.files.clear();
    await rm(this.directory, { recursive: true, force: true });
  }

  private async guarded(work: () => Promise<void>): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      await work();
    } catch {
      // A failed pass keeps the last copies; the next poll or listing tries again.
    } finally {
      this.busy = false;
    }
  }

  // Lists the sandbox, keeps the files still there, copies new ones and watches them all.
  private async sync(): Promise<void> {
    const source = this.required();
    const candidates = candidatesOf(await source.list());
    const seen = new Set<string>();
    let changed = this.status !== 'ready';
    for (const entry of candidates) {
      const fileId = fileIdOf(entry.path);
      seen.add(fileId);
      if (this.files.has(fileId)) continue;
      if (this.stopped) return;
      this.files.set(fileId, this.tracked(fileId, entry));
      if (entry.header) await this.copy(fileId);
      changed = true;
    }
    for (const fileId of [...this.files.keys()])
      if (!seen.has(fileId)) changed = this.files.delete(fileId) || changed;
    if (this.stopped) return;
    this.status = 'ready';
    this.reason = null;
    if (changed) this.rewatch(source);
    await this.check();
    if (changed) this.changed();
  }

  private tracked(fileId: string, entry: SandboxEntry & { header: boolean }): Tracked {
    return {
      header: entry.header,
      signature: null,
      file: {
        fileId,
        name: basename(entry.path).slice(0, 256),
        path: entry.path.slice(0, 1024),
        bytes: entry.bytes,
        readable: false,
        reason: entry.header ? null : NO_HEADER,
        revision: 0,
      },
    };
  }

  private rewatch(source: SandboxSource): void {
    this.stopWatching?.();
    const paths = [...this.files.values()]
      .filter((tracked) => tracked.header)
      .flatMap((tracked) => [tracked.file.path, companions(tracked.file.path).wal]);
    this.stopWatching = source.watch(paths, () => void this.guarded(() => this.check()));
  }

  // Copies again every database whose size or time, or its log's, moved since its last copy.
  private async check(): Promise<void> {
    const headed = [...this.files.values()].filter((tracked) => tracked.header);
    if (!headed.length) return;
    const paths = headed.flatMap((tracked) => [
      tracked.file.path,
      companions(tracked.file.path).wal,
    ]);
    const stamps = await this.required().stamps(paths);
    let moved = false;
    for (const tracked of headed) {
      if (this.stopped) return;
      if (signatureOf(stamps, tracked.file.path) === tracked.signature) continue;
      await this.copy(tracked.file.fileId);
      // A copy that failed waits for the next change instead of retrying every poll.
      if (!tracked.file.readable) tracked.signature = signatureOf(stamps, tracked.file.path);
      moved = true;
    }
    if (moved) this.changed();
  }

  private async copy(fileId: string): Promise<void> {
    const tracked = this.files.get(fileId);
    if (!tracked || this.stopped) return;
    const { file } = tracked;
    try {
      const destination = copyPathFor(this.directory, fileId);
      const copied = await copyDatabase(this.required(), file.path, destination);
      tracked.signature = copied.signature;
      const bytes = copied.bytes;
      tracked.file = { ...file, bytes, readable: true, reason: null, revision: file.revision + 1 };
    } catch (error) {
      tracked.signature = null;
      tracked.file = { ...file, readable: false, reason: reasonFor(error) };
    }
  }

  private required(): SandboxSource {
    if (!this.source) throw new Error('The app sandbox is not open.');
    return this.source;
  }
}
