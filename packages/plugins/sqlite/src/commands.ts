import { SQLITE_PAGE_ROWS } from '../../../protocol/src/sqlite-provider';
import type { SqliteCommand, SqliteResult } from '../../../protocol/src/sqlite-provider';
import { describeError } from './capture';
import { publishSnapshot, sqliteState } from './hub';
import { readRows, readSchema, refused } from './reads';

function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && 'value' in descriptor ? (descriptor.value as unknown) : undefined;
  } catch {
    return undefined;
  }
}

function name(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}

function parseCommand(command: unknown): SqliteCommand | undefined {
  const operation = field(command, 'operation');
  if (operation === 'resync') return { operation };
  const connectionId = field(command, 'connectionId');
  if (!name(connectionId)) return undefined;
  if (operation === 'read-schema') return { operation, connectionId };
  const table = field(command, 'table');
  const offset = field(command, 'offset');
  const limit = field(command, 'limit');
  if (
    operation !== 'read-rows' ||
    !name(table) ||
    typeof offset !== 'number' ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    typeof limit !== 'number' ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > SQLITE_PAGE_ROWS
  )
    return undefined;
  return { operation, connectionId, table, offset, limit };
}

// Serves BKB's requests: send the snapshot again, read a connection's schema or a page of one
// table. Every statement is built by the plugin; nothing in the request is run as SQL.
export function handleSqliteCommand(command: unknown): SqliteResult | Promise<SqliteResult> {
  const parsed = parseCommand(command);
  if (!parsed) return refused('The request was not understood.');
  if (parsed.operation === 'resync') {
    publishSnapshot();
    return { outcome: 'done' };
  }
  const connection = sqliteState().connections.get(parsed.connectionId);
  if (!connection) return refused('That database connection is not open in the app.');
  const read =
    parsed.operation === 'read-schema'
      ? readSchema(connection)
      : readRows(connection, parsed.table, parsed.offset, parsed.limit);
  return read.catch((error: unknown) => refused('The read failed: ' + describeError(error)));
}
