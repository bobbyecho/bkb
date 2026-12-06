import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// A real WAL-mode database written by a connection that stays open, so its rows are still in
// the -wal file the way an app leaves them.
export function walDatabase(directory: string, name = 'app.db'): DatabaseSync {
  const db = new DatabaseSync(join(directory, name));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;');
  return db;
}

export function temporaryFolder(prefix: string): { path: string; remove(): void } {
  const path = mkdtempSync(join(tmpdir(), prefix));
  return { path, remove: () => rmSync(path, { recursive: true, force: true }) };
}
