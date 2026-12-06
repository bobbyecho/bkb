import { z } from 'zod';
import { diagnosticCountSchema, diagnosticIdSchema, valuePreviewSchema } from './common';
import {
  SQLITE_BLOB_PREVIEW_BYTES,
  SQLITE_CELL_CHARACTERS,
  SQLITE_PAGE_ROWS,
  SQLITE_STATEMENT_CHARACTERS,
} from '../sqlite-provider';

// Wire schemas for the `bkb.sqlite` channel and the SQLite plugin's requests; the shapes are
// described in sqlite-provider.ts.

const name = z.string().min(1).max(1024);
const nullableCount = diagnosticCountSchema.nullable();

export const sqliteLibrarySchema = z.strictObject({
  package: z.string().min(1).max(214),
  version: z.string().max(64).nullable(),
  adapter: z.boolean(),
});

export const sqliteConnectionSchema = z.strictObject({
  connectionId: diagnosticIdSchema,
  library: z.string().min(1).max(214),
  name,
});

export const sqliteStatementSchema = z.strictObject({
  connectionId: diagnosticIdSchema,
  statementId: diagnosticIdSchema,
  sql: z.string().max(SQLITE_STATEMENT_CHARACTERS),
  sqlTruncated: z.boolean(),
  params: valuePreviewSchema.nullable(),
  method: z.string().min(1).max(64),
  startedAt: diagnosticCountSchema,
  durationMs: z.number().finite().nonnegative().nullable(),
  rows: nullableCount,
  changes: nullableCount,
  lastInsertRowId: z.number().int().nullable(),
  error: z.string().max(1024).nullable(),
  transactionId: diagnosticIdSchema.nullable(),
  write: z.boolean(),
});

const timestamp = { timestamp: diagnosticCountSchema };

export const sqliteEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...timestamp,
    kind: z.literal('snapshot'),
    libraries: z.array(sqliteLibrarySchema).max(16),
    connections: z.array(sqliteConnectionSchema).max(64),
  }),
  z.strictObject({
    ...timestamp,
    kind: z.literal('connection-opened'),
    connection: sqliteConnectionSchema,
  }),
  z.strictObject({
    ...timestamp,
    kind: z.literal('connection-closed'),
    connectionId: diagnosticIdSchema,
  }),
  z.strictObject({ ...timestamp, kind: z.literal('statement'), statement: sqliteStatementSchema }),
]);

export const sqliteCellSchema = z.union([
  z.null(),
  z.number().finite(),
  z.strictObject({
    kind: z.literal('text'),
    value: z.string().max(SQLITE_CELL_CHARACTERS),
    length: diagnosticCountSchema,
  }),
  z.strictObject({ kind: z.literal('integer'), value: z.string().regex(/^-?\d{1,20}$/) }),
  z.strictObject({
    kind: z.literal('blob'),
    bytes: diagnosticCountSchema,
    hex: z
      .string()
      .max(SQLITE_BLOB_PREVIEW_BYTES * 2)
      .regex(/^[0-9a-f]*$/),
  }),
]);

export const sqliteColumnSchema = z.strictObject({
  name: z.string().max(256),
  type: z.string().max(128),
  notNull: z.boolean(),
  primaryKey: diagnosticCountSchema,
  defaultValue: z.string().max(256).nullable(),
});

export const sqliteTableSchema = z.strictObject({
  name: z.string().min(1).max(256),
  type: z.enum(['table', 'view']),
  withoutRowid: z.boolean(),
  columns: z.array(sqliteColumnSchema).max(512),
  indexes: z.array(z.string().max(256)).max(128),
  rowCount: nullableCount,
});

export const sqliteCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('resync') }),
  z.strictObject({ operation: z.literal('read-schema'), connectionId: diagnosticIdSchema }),
  z.strictObject({
    operation: z.literal('read-rows'),
    connectionId: diagnosticIdSchema,
    table: z.string().min(1).max(256),
    offset: diagnosticCountSchema,
    limit: z.number().int().min(1).max(SQLITE_PAGE_ROWS),
  }),
]);

export const sqliteResultSchema = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('done') }),
  z.strictObject({ outcome: z.literal('refused'), reason: z.string().max(256) }),
  z.strictObject({
    outcome: z.literal('schema'),
    tables: z.array(sqliteTableSchema).max(512),
    truncated: z.boolean(),
  }),
  z.strictObject({
    outcome: z.literal('rows'),
    columns: z.array(z.string().max(256)).max(512),
    rows: z.array(z.array(sqliteCellSchema).max(512)).max(SQLITE_PAGE_ROWS),
    offset: diagnosticCountSchema,
    nextOffset: nullableCount,
  }),
]);

export type SqliteEventPayload = z.infer<typeof sqliteEventSchema>;
export type SqliteCommandPayload = z.infer<typeof sqliteCommandSchema>;
export type SqliteResultPayload = z.infer<typeof sqliteResultSchema>;
