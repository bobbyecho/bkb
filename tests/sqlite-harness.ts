import { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import { sqliteEventSchema, sqliteResultSchema } from '../packages/protocol/src/diagnostics/sqlite';
import type {
  SqliteEvent,
  SqliteResult,
  SqliteStatement,
} from '../packages/protocol/src/sqlite-provider';
import { createCapture } from '../packages/plugins/sqlite/src/capture';
import { onSqliteEvent, sqliteState } from '../packages/plugins/sqlite/src/hub';
import type { BkbReadStatement } from '../packages/plugins/sqlite/src/read-statements';
import type { ConnectionHandle } from '../packages/plugins/sqlite/src/types';

// Shared helpers for the SQLite plugin tests: a clean plugin state, the events it published
// (each checked against the wire schema), and a connection backed by node:sqlite.

export function resetSqlite(): void {
  const global = globalThis as Record<string, unknown>;
  delete global.__BKB_SQLITE_V1__;
  delete global.__BKB_SQLITE_EVENTS_V1__;
}

export function recordEvents() {
  const events: SqliteEvent[] = [];
  const stop = onSqliteEvent((event) => {
    expect(sqliteEventSchema.safeParse(event).success).toBe(true);
    events.push(event);
  });
  const statements = (): SqliteStatement[] =>
    events.flatMap((event) => (event.kind === 'statement' ? [event.statement] : []));
  return { events, stop, statements };
}

// Lets timers and promise callbacks of the look-alike libraries run.
export function settle(milliseconds = 20): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function expectResult(result: SqliteResult): SqliteResult {
  expect(sqliteResultSchema.safeParse(result).success).toBe(true);
  return result;
}

// A connection registered with the plugin that reads straight from node:sqlite.
export function sqliteConnection(database: DatabaseSync, name = 'test.db'): ConnectionHandle {
  const read = (statement: BkbReadStatement) => {
    const prepared = database.prepare(statement.sql);
    const columns = prepared.columns().map((column) => column.name);
    const rows = prepared.all(...statement.params) as Array<Record<string, unknown>>;
    return Promise.resolve({ columns, rows: rows.map((row) => columns.map((key) => row[key])) });
  };
  return createCapture('test-library').opened(name, read);
}

export function openConnections(): string[] {
  return [...sqliteState().connections.keys()];
}

// A method read off a prototype, for checking whether it was replaced.
export function methodOf(target: unknown, name: string): unknown {
  return (target as Record<string, unknown>)[name];
}

export function memoryDatabase(setup: string): DatabaseSync {
  const database = new DatabaseSync(':memory:');
  database.exec(setup);
  return database;
}
