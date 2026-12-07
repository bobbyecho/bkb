import { expect, it } from 'vitest';
import {
  isInternalTable,
  queryLogUnavailable,
  refreshKey,
  sqliteDatabases,
  sqliteFilesFor,
  sqliteModel,
} from '../apps/desktop/src/renderer/sqlite-model';
import { pluginState } from '../apps/desktop/src/renderer/plugin-state';
import { pluginEntryFor } from '../apps/desktop/src/renderer/plugins';
import type { SqliteFilesState } from '../packages/protocol/src';
import type { AgentSnapshot, LogEvent, Target } from '../packages/protocol/src/models';
import type { SqliteEventPayload } from '../packages/protocol/src/diagnostics/sqlite';

const target = { id: 'w:r', workspaceId: 'w', runtimeInstanceId: 'r' } as Target;
let sequence = 0;

function event(
  payload: SqliteEventPayload | Record<string, unknown>,
  patch: Partial<LogEvent> = {},
): LogEvent {
  sequence += 1;
  return {
    eventId: 'e' + sequence,
    sequence,
    timestamp: sequence,
    channel: 'bkb.sqlite',
    kind: 'log',
    name: 'sqlite',
    level: 'info',
    payload: payload as LogEvent['payload'],
    tags: {},
    projectId: 'p',
    workspaceId: 'w',
    targetId: 'w:r',
    runtimeInstanceId: 'r',
    source: 'sdk',
    ...patch,
  };
}

const connection = (connectionId: string, name: string) => ({
  connectionId,
  library: 'expo-sqlite',
  name,
});
const snapshot = (adapter = true) =>
  event({
    kind: 'snapshot',
    timestamp: 1,
    libraries: [{ package: 'expo-sqlite', version: '58.0.18', adapter }],
    connections: [connection('c1', 'app.db')],
  });
const statement = (statementId: string, write: boolean, connectionId = 'c1') =>
  event({
    kind: 'statement',
    timestamp: 2,
    statement: {
      connectionId,
      statementId,
      sql: write ? 'INSERT INTO todos (title) VALUES (?)' : 'SELECT * FROM todos',
      sqlTruncated: false,
      params: null,
      method: 'runAsync',
      startedAt: 2,
      durationMs: 0.4,
      rows: write ? null : 3,
      changes: write ? 1 : null,
      lastInsertRowId: write ? 7 : null,
      error: null,
      transactionId: null,
      write,
    },
  });
const files = (names: string[], revision = 1): SqliteFilesState => ({
  targetId: 'w:r',
  status: 'ready',
  reason: null,
  files: names.map((name) => ({
    fileId: 'f-' + name,
    name,
    path: 'databases/' + name,
    bytes: 4096,
    readable: true,
    reason: null,
    revision,
  })),
});

it('follows connections opened and closed after the snapshot and keeps statements oldest first', () => {
  const model = sqliteModel(
    [
      snapshot(),
      event({ kind: 'connection-opened', timestamp: 3, connection: connection('c2', 'cache.db') }),
      statement('s1', false, 'c2'),
      event({ kind: 'connection-closed', timestamp: 4, connectionId: 'c2' }),
      statement('s2', true),
      event({ kind: 'statement', timestamp: 5 }),
      statement('other', true, 'c1'),
    ].map((entry, index) => (index === 6 ? { ...entry, targetId: 'w:other' } : entry)),
    target,
  );
  expect(model.reported).toBe(true);
  expect(model.connections.map((entry) => entry.name)).toEqual(['app.db']);
  expect(
    model.statements.map((entry) => [entry.statement.statementId, entry.connection?.name]),
  ).toEqual([
    ['s1', 'cache.db'],
    ['s2', 'app.db'],
  ]);
});

it('names the library in the query log message only when no adapter runs', () => {
  expect(queryLogUnavailable(sqliteModel([snapshot(true)], target))).toBeUndefined();
  expect(queryLogUnavailable(sqliteModel([snapshot(false)], target))).toBe(
    'The query log is not available for expo-sqlite.',
  );
  expect(queryLogUnavailable(sqliteModel([], target))).toBe(
    'The query log is not available for the SQLite library in this app.',
  );
});

it('lists app connections first and a file once when the app already shows it', () => {
  const model = sqliteModel([snapshot()], target);
  const databases = sqliteDatabases(model, files(['app.db', 'legacy.db']));
  expect(databases.map((database) => [database.source, database.name])).toEqual([
    ['app', 'app.db'],
    ['file', 'legacy.db'],
  ]);
});

it('names every database by its file name and lists them by name, whatever their source', () => {
  const model = sqliteModel(
    [
      event({
        kind: 'snapshot',
        timestamp: 1,
        libraries: [{ package: 'expo-sqlite', version: '57.0.2', adapter: true }],
        connections: [
          {
            connectionId: 'c1',
            library: 'expo-sqlite',
            name: '/data/data/com.example/files/SQLite/delivery.db',
          },
        ],
      }),
    ],
    target,
  );
  const listed = sqliteDatabases(
    model,
    files(['offline-queue.db', 'delivery.db', 'master-data.db']),
  );
  expect(listed.map((database) => [database.name, database.source])).toEqual([
    ['delivery.db', 'app'],
    ['master-data.db', 'file'],
    ['offline-queue.db', 'file'],
  ]);
});

it('shows a file the app opened twice once, and refreshes it for a write on either connection', () => {
  const path = '/data/data/com.example/files/SQLite/offline-queue.db';
  const opened = [
    snapshot(),
    event({ kind: 'connection-opened', timestamp: 2, connection: connection('q1', path) }),
    event({ kind: 'connection-opened', timestamp: 3, connection: connection('q2', path) }),
    event({ kind: 'connection-opened', timestamp: 4, connection: connection('m1', ':memory:') }),
    event({ kind: 'connection-opened', timestamp: 5, connection: connection('m2', ':memory:') }),
  ];
  const model = sqliteModel(opened, target);
  const listed = sqliteDatabases(model, files(['offline-queue.db']));
  expect(listed.map((database) => [database.name, database.source])).toEqual([
    [':memory:', 'app'],
    [':memory:', 'app'],
    ['app.db', 'app'],
    ['offline-queue.db', 'app'],
  ]);
  const queue = listed[3];
  if (queue?.source !== 'app') throw new Error('expected an app database');
  expect(queue.connectionIds).toEqual(['q1', 'q2']);
  const written = sqliteModel([...opened, statement('s1', true, 'q2')], target);
  expect(refreshKey(written, queue)).not.toBe(refreshKey(model, queue));
});

it('treats the bookkeeping tables of SQLite, Android and Room as internal, not app tables', () => {
  expect(
    ['android_metadata', 'room_master_table', 'sqlite_sequence', 'sqlite_stat1'].every(
      isInternalTable,
    ),
  ).toBe(true);
  expect(['reasons', '__drizzle_migrations', 'sqlite_users'].some(isInternalTable)).toBe(false);
});

it('refreshes a database for a write on its own connection, not for reads or other connections', () => {
  const read = sqliteModel([snapshot(), statement('s1', false)], target);
  const app = sqliteDatabases(read, undefined)[0];
  if (!app) throw new Error('expected a database');
  const before = refreshKey(read, app);
  const otherWrite = sqliteModel(
    [snapshot(), statement('s1', false), statement('s2', true, 'c9')],
    target,
  );
  expect(refreshKey(otherWrite, app)).toBe(before);
  const ownWrite = sqliteModel([snapshot(), statement('s1', false), statement('s3', true)], target);
  expect(refreshKey(ownWrite, app)).not.toBe(before);
  const file = sqliteDatabases(read, files(['legacy.db'], 4))[1];
  if (!file) throw new Error('expected a file');
  expect(refreshKey(read, file)).toBe('revision:4');
});

it('finds the files state of the shown runtime only', () => {
  const state = files(['a.db']);
  expect(sqliteFilesFor([state], target)).toBe(state);
  expect(sqliteFilesFor([{ ...state, targetId: 'w:other' }], target)).toBeUndefined();
  expect(sqliteFilesFor([state], undefined)).toBeUndefined();
});

it('marks the SQLite sidebar entry from the app capability and opens its setup otherwise', () => {
  expect(pluginEntryFor('sqlite')).toMatchObject({
    packageName: '@bkbdev/plugin-sqlite',
    label: 'SQLite',
  });
  const app = (status: string) => ({
    id: 't',
    workspaceId: 'w',
    source: 'sdk',
    kind: 'runtime',
    status: 'connected',
    capabilities: { sqlite: { status, reason: 'x' } },
  });
  const snapshotWith = (...targets: unknown[]) => ({ targets }) as unknown as AgentSnapshot;
  expect(pluginState(snapshotWith(app('available')), 'w', 'sqlite')).toBe('active');
  expect(pluginState(snapshotWith(app('unavailable')), 'w', 'sqlite')).toBe('setup');
  expect(pluginState(snapshotWith(), 'w', 'sqlite')).toBe('unknown');
});
