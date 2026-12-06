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

export type SqliteDatabase =
  | { id: string; source: 'app'; name: string; library: string; connectionId: string }
  | { id: string; source: 'file'; name: string; file: SqliteFile };

function baseName(path: string): string {
  return path.split(/[\\/]/).at(-1) ?? path;
}

// The databases to list: each open app connection, then each file the agent found that no app
// connection already shows (a file open through an adapter is shown once, through the app).
export function sqliteDatabases(
  model: SqliteModel,
  files: SqliteFilesState | undefined,
): SqliteDatabase[] {
  const fromApp: SqliteDatabase[] = model.connections.map((connection) => ({
    id: 'app:' + connection.connectionId,
    source: 'app',
    name: connection.name,
    library: connection.library,
    connectionId: connection.connectionId,
  }));
  const appNames = new Set(model.connections.map((connection) => baseName(connection.name)));
  const fromFiles: SqliteDatabase[] = (files?.files ?? [])
    .filter((file) => !appNames.has(file.name))
    .map((file) => ({ id: 'file:' + file.fileId, source: 'file', name: file.name, file }));
  return [...fromApp, ...fromFiles];
}

// What makes a database's tables worth reading again: the newest write the app made through
// that connection, or the file's copy revision.
export function refreshKey(model: SqliteModel, database: SqliteDatabase): string {
  if (database.source === 'file') return 'revision:' + database.file.revision;
  const writes = model.statements.filter(
    (entry) => entry.statement.connectionId === database.connectionId && entry.statement.write,
  );
  return 'write:' + (writes.at(-1)?.id ?? 'none');
}

export function sqliteFilesFor(
  states: SqliteFilesState[] | undefined,
  target: Target | undefined,
): SqliteFilesState | undefined {
  return target ? states?.find((state) => state.targetId === target.id) : undefined;
}
