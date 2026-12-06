import { createEventHub } from '@bkbdev/core/plugin';
import type {
  SqliteConnection,
  SqliteEvent,
  SqliteLibrary,
} from '../../../protocol/src/sqlite-provider';
import type { ConnectionHandle } from './types';

// The plugin's state lives on the global object, like the other plugins': Metro can load the
// package once for the registration and once for the app's own import of `trackOpSqlite`.
interface SqliteState {
  connections: Map<string, ConnectionHandle>;
  libraries: SqliteLibrary[];
  nextId: number;
  failures: number;
  started: boolean;
  // Patches one op-sqlite connection; set while the op-sqlite adapter is installed.
  opSqliteTracker: ((database: unknown) => void) | null;
}

declare const global: { __BKB_SQLITE_V1__?: SqliteState };

const events = createEventHub<SqliteEvent>('__BKB_SQLITE_EVENTS_V1__');

export function sqliteState(): SqliteState {
  const existing = global.__BKB_SQLITE_V1__;
  if (existing) return existing;
  const created: SqliteState = {
    connections: new Map(),
    libraries: [],
    nextId: 0,
    failures: 0,
    started: false,
    opSqliteTracker: null,
  };
  global.__BKB_SQLITE_V1__ = created;
  return created;
}

// A short id, unique in this JavaScript runtime: 'c1', 's2', 't3'.
export function nextId(prefix: string): string {
  const state = sqliteState();
  state.nextId += 1;
  return prefix + state.nextId;
}

export function countFailure(): void {
  sqliteState().failures += 1;
}

export function describeConnection(handle: ConnectionHandle): SqliteConnection {
  return { connectionId: handle.connectionId, library: handle.library, name: handle.name };
}

// Every library found and every connection open now. Sent at start and on `resync`.
export function publishSnapshot(): void {
  const state = sqliteState();
  events.publish({
    kind: 'snapshot',
    timestamp: Date.now(),
    libraries: state.libraries.slice(0, 16),
    connections: [...state.connections.values()].slice(0, 64).map(describeConnection),
  });
}

export const publishSqliteEvent = events.publish;
export const onSqliteEvent = events.subscribe;

// Events lost before BKB listened, and statements an adapter failed to report.
export function droppedSqliteEvents(): number {
  return events.droppedCount() + sqliteState().failures;
}
