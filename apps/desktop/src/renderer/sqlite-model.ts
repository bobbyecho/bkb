import { SQLITE_CHANNEL } from '@bkb/protocol';
import type {
  LogEvent,
  SqliteConnection,
  SqliteFile,
  SqliteFilesState,
  SqliteLibrary,
  Target,
} from '@bkb/protocol';
import { sqliteEventSchema } from '@bkb/protocol/diagnostics';
import type { SqliteEventPayload } from '@bkb/protocol/diagnostics';

// What the SQLite tool shows for one app runtime, derived from the plugin's `bkb.sqlite` events
// (decision 0012) and the agent's file fallback state.

// A statement as the wire schema accepts it (its parameters may be text, JSON or a preview).
export type StatementRecord = Extract<SqliteEventPayload, { kind: 'statement' }>['statement'];

export interface StatementEntry {
  id: string;
  statement: StatementRecord;
  connection: SqliteConnection | undefined;
}

export interface SqliteModel {
  // Whether the plugin has said anything yet; its first event is a snapshot.
  reported: boolean;
  libraries: SqliteLibrary[];
  connections: SqliteConnection[];
  // Every connection ever seen, so a statement of a closed one still names it.
  known: Map<string, SqliteConnection>;
  statements: StatementEntry[];
}

function eventsOf(events: LogEvent[], target: Target): LogEvent[] {
  return events.filter(
    (event) =>
      event.channel === SQLITE_CHANNEL &&
      event.targetId === target.id &&
      event.runtimeInstanceId === target.runtimeInstanceId,
  );
}

export function sqliteModel(events: LogEvent[], target: Target): SqliteModel {
  const model: SqliteModel = {
    reported: false,
    libraries: [],
    connections: [],
    known: new Map(),
    statements: [],
  };
  const open = new Map<string, SqliteConnection>();
  for (const event of eventsOf(events, target)) {
    const parsed = sqliteEventSchema.safeParse(event.payload);
    if (!parsed.success) continue;
    const payload = parsed.data;
    model.reported = true;
    if (payload.kind === 'snapshot') {
      model.libraries = payload.libraries;
      open.clear();
      for (const connection of payload.connections) open.set(connection.connectionId, connection);
    } else if (payload.kind === 'connection-opened') {
      open.set(payload.connection.connectionId, payload.connection);
    } else if (payload.kind === 'connection-closed') {
      open.delete(payload.connectionId);
    } else {
      const { statement } = payload;
      model.statements.push({ id: event.eventId, statement, connection: undefined });
    }
    for (const connection of open.values()) model.known.set(connection.connectionId, connection);
  }
  model.connections = [...open.values()];
  for (const entry of model.statements)
    entry.connection = model.known.get(entry.statement.connectionId);
  return model;
}

// The query log needs an adapter. Without one the message names the library the plugin found,
// else stays generic (docs/SQLITE-PLAN.md section 3).
export function queryLogUnavailable(model: SqliteModel): string | undefined {
  if (model.libraries.some((library) => library.adapter)) return undefined;
  const named = model.libraries.find((library) => !library.adapter);
  return (
    'The query log is not available for ' +
    (named?.package ?? 'the SQLite library in this app') +
    '.'
  );
}

// `name` is the database's file name: an app connection reports its full path, a file its name,
// and the developer only needs the name (docs/SQLITE-PLAN.md section 8). An app database holds
// every open connection to its file (an app may open one file more than once); it is read
// through the first.
export type SqliteDatabase =
  | { id: string; source: 'app'; name: string; library: string; connectionIds: string[] }
  | { id: string; source: 'file'; name: string; file: SqliteFile };

// Tables SQLite, Android and Room keep for themselves; they are never listed.
const INTERNAL_TABLES = /^(android_metadata|room_master_table|sqlite_sequence|sqlite_stat\d)$/;

export function isInternalTable(name: string): boolean {
  return INTERNAL_TABLES.test(name);
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).at(-1) ?? path;
}

// In-memory and temporary databases are private to their connection, so two of them are never
// the same database.
function databaseKey(connection: SqliteConnection): string {
  const shared = connection.name !== '' && !connection.name.startsWith(':memory:');
  return shared ? 'app:' + connection.name : 'app:' + connection.connectionId;
}

// One entry per file the app has open, however many connections it opened to it.
function appDatabases(connections: SqliteConnection[]): SqliteDatabase[] {
  const byFile = new Map<string, Extract<SqliteDatabase, { source: 'app' }>>();
  for (const connection of connections) {
    const id = databaseKey(connection);
    const known = byFile.get(id);
    if (known) known.connectionIds.push(connection.connectionId);
    else
      byFile.set(id, {
        id,
        source: 'app',
        name: baseName(connection.name),
        library: connection.library,
        connectionIds: [connection.connectionId],
      });
  }
  return [...byFile.values()];
}

// The databases to list: each file the app has open, then each file the agent found that the app
// does not already show (a file open through an adapter is shown once, through the app).
export function sqliteDatabases(
  model: SqliteModel,
  files: SqliteFilesState | undefined,
): SqliteDatabase[] {
  const fromApp = appDatabases(model.connections);
  const appNames = new Set(fromApp.map((database) => database.name));
  const fromFiles: SqliteDatabase[] = (files?.files ?? [])
    .filter((file) => !appNames.has(file.name))
    .map((file) => ({ id: 'file:' + file.fileId, source: 'file', name: file.name, file }));
  // By name, so a database keeps its place when the app opens it and its source changes.
  return [...fromApp, ...fromFiles].sort((a, b) => a.name.localeCompare(b.name));
}

// What makes a database's tables worth reading again: the newest write the app made through
// any of its connections, or the file's copy revision.
export function refreshKey(model: SqliteModel, database: SqliteDatabase): string {
  if (database.source === 'file') return 'revision:' + database.file.revision;
  const writes = model.statements.filter(
    (entry) =>
      entry.statement.write && database.connectionIds.includes(entry.statement.connectionId),
  );
  return 'write:' + (writes.at(-1)?.id ?? 'none');
}

export function sqliteFilesFor(
  states: SqliteFilesState[] | undefined,
  target: Target | undefined,
): SqliteFilesState | undefined {
  return target ? states?.find((state) => state.targetId === target.id) : undefined;
}
