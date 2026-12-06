import type { ValuePreview } from './value-preview';

// What the SQLite plugin reports and answers (decision 0012, docs/SQLITE-PLAN.md). The SDK
// imports this file, so it has no dependencies; the wire schemas are in diagnostics/sqlite.ts.

// Statement text is cut to this many characters; the event says when it was cut.
export const SQLITE_STATEMENT_CHARACTERS = 4000;
// Rows one read may ask for. The app returns fewer when the reply would not fit one frame
// (MAX_PLUGIN_RESULT_CHARACTERS) and says where the next page starts.
export const SQLITE_PAGE_ROWS = 100;
// Text of one cell is cut to this many characters; its full length is kept.
export const SQLITE_CELL_CHARACTERS = 200;
// Leading bytes of a BLOB shown in hex.
export const SQLITE_BLOB_PREVIEW_BYTES = 32;

// A SQLite library the plugin found in the project, and whether its adapter is running.
export interface SqliteLibrary {
  package: string;
  version: string | null;
  adapter: boolean;
}

// One open connection an adapter sees. `name` is the file name or path the app opened, or
// ':memory:'.
export interface SqliteConnection {
  connectionId: string;
  library: string;
  name: string;
}

export interface SqliteStatement {
  connectionId: string;
  statementId: string;
  sql: string;
  sqlTruncated: boolean;
  params: ValuePreview | null;
  // The library method the app called: 'runAsync', 'execute', 'executeSql'.
  method: string;
  startedAt: number;
  durationMs: number | null;
  rows: number | null;
  changes: number | null;
  lastInsertRowId: number | null;
  error: string | null;
  transactionId: string | null;
  // The statement changed data or schema; the desktop refreshes Tables for it.
  write: boolean;
}

export type SqliteEvent =
  // Sent at start and on `resync`: every library found and every connection open now.
  | {
      kind: 'snapshot';
      timestamp: number;
      libraries: SqliteLibrary[];
      connections: SqliteConnection[];
    }
  | { kind: 'connection-opened'; timestamp: number; connection: SqliteConnection }
  | { kind: 'connection-closed'; timestamp: number; connectionId: string }
  | { kind: 'statement'; timestamp: number; statement: SqliteStatement };

// One cell as BKB shows it. Text longer than SQLITE_CELL_CHARACTERS keeps its full length.
export type SqliteCell =
  | null
  | number
  | { kind: 'text'; value: string; length: number }
  | { kind: 'integer'; value: string } // beyond Number.MAX_SAFE_INTEGER
  | { kind: 'blob'; bytes: number; hex: string };

export interface SqliteColumn {
  name: string;
  type: string;
  notNull: boolean;
  primaryKey: number; // position in the primary key, 0 when not part of it
  defaultValue: string | null;
}

export interface SqliteTable {
  name: string;
  type: 'table' | 'view';
  withoutRowid: boolean;
  columns: SqliteColumn[];
  indexes: string[];
  rowCount: number | null;
}

// What the desktop asks the app. The app builds every statement itself from these fields; it
// never runs text it receives, so a read cannot write.
export type SqliteCommand =
  | { operation: 'resync' }
  | { operation: 'read-schema'; connectionId: string }
  | { operation: 'read-rows'; connectionId: string; table: string; offset: number; limit: number };

export type SqliteResult =
  | { outcome: 'done' }
  | { outcome: 'refused'; reason: string }
  // `truncated`: tables beyond what one reply holds were left out (they come in name order).
  | { outcome: 'schema'; tables: SqliteTable[]; truncated: boolean }
  | {
      outcome: 'rows';
      columns: string[];
      rows: SqliteCell[][];
      offset: number;
      // Where the next page starts, or null after the last row.
      nextOffset: number | null;
    };
