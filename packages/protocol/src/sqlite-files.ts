import { z } from 'zod';
import {
  diagnosticCountSchema,
  diagnosticIdSchema,
  runtimeScopeSchema,
} from './diagnostics/common';
import { SQLITE_PAGE_ROWS } from './sqlite-provider';

// The SQLite file fallback (decision 0012, docs/SQLITE-PLAN.md section 6): while the SQLite tool
// is open, the agent lists the app's sandbox, copies each database it finds and reads the copy.
// The desktop asks through the `sqlite-files` agent command; the files and their state travel in
// the snapshot, and a file's `revision` grows each time its copy changes.

// Database files the agent lists for one app.
export const SQLITE_FILE_LIMIT = 64;

const reason = z.string().min(1).max(256);

export const sqliteFileActionSchema = z.discriminatedUnion('operation', [
  // Start listing and copying; repeated calls keep the one watch.
  z.strictObject({ scope: runtimeScopeSchema, operation: z.literal('watch') }),
  z.strictObject({ scope: runtimeScopeSchema, operation: z.literal('unwatch') }),
  // Deletes the copies; the next watch copies again.
  z.strictObject({ scope: runtimeScopeSchema, operation: z.literal('clear') }),
  z.strictObject({
    scope: runtimeScopeSchema,
    operation: z.literal('read-schema'),
    fileId: diagnosticIdSchema,
  }),
  z.strictObject({
    scope: runtimeScopeSchema,
    operation: z.literal('read-rows'),
    fileId: diagnosticIdSchema,
    table: z.string().min(1).max(256),
    offset: diagnosticCountSchema,
    limit: z.number().int().min(1).max(SQLITE_PAGE_ROWS),
  }),
]);

// One file found in the sandbox. A file named like a database without the SQLite header, or one
// that could not be copied, is listed with `readable: false` and the reason.
export const sqliteFileSchema = z.strictObject({
  fileId: diagnosticIdSchema,
  name: z.string().min(1).max(256),
  path: z.string().min(1).max(1024),
  bytes: diagnosticCountSchema,
  readable: z.boolean(),
  reason: reason.nullable(),
  revision: diagnosticCountSchema,
});

export const sqliteFilesStateSchema = z.strictObject({
  targetId: diagnosticIdSchema,
  status: z.enum(['listing', 'ready', 'unavailable']),
  reason: reason.nullable(),
  files: z.array(sqliteFileSchema).max(SQLITE_FILE_LIMIT),
});

export type SqliteFileAction = z.infer<typeof sqliteFileActionSchema>;
export type SqliteFile = z.infer<typeof sqliteFileSchema>;
export type SqliteFilesState = z.infer<typeof sqliteFilesStateSchema>;
