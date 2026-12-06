import { describe, expect, it } from 'vitest';
import { SQLITE_CHANNEL, pluginActionSchema } from '../packages/protocol/src';
import {
  pluginPayloadSchema,
  sqliteCommandSchema,
  sqliteEventSchema,
  sqliteResultSchema,
} from '../packages/protocol/src/diagnostics';

const statement = {
  connectionId: 'c1',
  statementId: 's1',
  sql: 'INSERT INTO todos (title) VALUES (?)',
  sqlTruncated: false,
  params: { status: 'available', format: 'javascript-preview', text: "['Buy milk']" },
  method: 'runAsync',
  startedAt: 1,
  durationMs: 0.4,
  rows: null,
  changes: 1,
  lastInsertRowId: 7,
  error: null,
  transactionId: null,
  write: true,
};

describe('SQLite wire contract', () => {
  it('accepts the plugin events on the bkb.sqlite channel', () => {
    expect(pluginPayloadSchema(SQLITE_CHANNEL)).toBe(sqliteEventSchema);
    const snapshot = {
      kind: 'snapshot',
      timestamp: 1,
      libraries: [{ package: 'expo-sqlite', version: '58.0.18', adapter: true }],
      connections: [{ connectionId: 'c1', library: 'expo-sqlite', name: 'app.db' }],
    };
    expect(sqliteEventSchema.safeParse(snapshot).success).toBe(true);
    expect(
      sqliteEventSchema.safeParse({ kind: 'statement', timestamp: 2, statement }).success,
    ).toBe(true);
    expect(
      sqliteEventSchema.safeParse({
        kind: 'statement',
        timestamp: 2,
        statement: { ...statement, sql: 1 },
      }).success,
    ).toBe(false);
  });

  it('takes only structured reads, never statement text', () => {
    expect(
      sqliteCommandSchema.safeParse({
        operation: 'read-rows',
        connectionId: 'c1',
        table: 'todos',
        offset: 0,
        limit: 100,
      }).success,
    ).toBe(true);
    expect(
      sqliteCommandSchema.safeParse({
        operation: 'read-rows',
        connectionId: 'c1',
        table: 'todos',
        offset: 0,
        limit: 101,
      }).success,
    ).toBe(false);
    expect(
      sqliteCommandSchema.safeParse({ operation: 'execute', sql: 'DELETE FROM todos' }).success,
    ).toBe(false);
    const action = {
      capability: 'sqlite',
      workspaceId: 'w',
      targetId: 't',
      runtimeInstanceId: 'r',
      command: { operation: 'read-schema', connectionId: 'c1' },
    };
    expect(pluginActionSchema.safeParse(action).success).toBe(true);
  });

  it('describes cells as numbers, cut text, big integers and BLOB previews', () => {
    const rows = {
      outcome: 'rows',
      columns: ['id', 'title', 'big', 'photo', 'note'],
      rows: [
        [
          1,
          { kind: 'text', value: 'Buy milk', length: 8 },
          { kind: 'integer', value: '9007199254740993' },
          { kind: 'blob', bytes: 2048, hex: 'ffd8ffe0' },
          null,
        ],
      ],
      offset: 0,
      nextOffset: null,
    };
    expect(sqliteResultSchema.safeParse(rows).success).toBe(true);
    expect(
      sqliteResultSchema.safeParse({ ...rows, rows: [[{ kind: 'blob', bytes: 1, hex: 'ZZ' }]] })
        .success,
    ).toBe(false);
  });
});
