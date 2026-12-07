import { SQLITE_PAGE_ROWS } from '@bkb/protocol';
import type { SqliteFileAction, SqliteResult, Target } from '@bkb/protocol';
import { sendSqliteCommand } from './plugin-requests';
import type { SqliteDatabase } from './sqlite-model';
import type { SqliteReader } from './sqlite-pages';

// Reads one database wherever it comes from: through the app's own connection (the plugin's
// commands) or from the agent's copy of its file. Both answer with the same result shapes.

export function fileScope(target: Target): SqliteFileAction['scope'] {
  return {
    kind: 'runtime',
    projectId: target.projectId,
    workspaceId: target.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
  };
}

async function fileRead(action: SqliteFileAction): Promise<SqliteResult> {
  const result = await window.bkb.sqliteFiles(action);
  if (!result) throw new Error('BKB returned no result for this database.');
  return result;
}

export function readerFor(target: Target, database: SqliteDatabase): SqliteReader {
  if (database.source === 'app') {
    const connectionId = database.connectionIds[0] ?? '';
    return {
      schema: () => sendSqliteCommand(target, { operation: 'read-schema', connectionId }),
      rows: (table, offset) =>
        sendSqliteCommand(target, {
          operation: 'read-rows',
          connectionId,
          table,
          offset,
          limit: SQLITE_PAGE_ROWS,
        }),
    };
  }
  const scope = fileScope(target);
  const { fileId } = database.file;
  return {
    schema: () => fileRead({ scope, operation: 'read-schema', fileId }),
    rows: (table, offset) =>
      fileRead({ scope, operation: 'read-rows', fileId, table, offset, limit: SQLITE_PAGE_ROWS }),
  };
}

// Watch the app's sandbox while the tool shows this runtime; the agent ends the watch on
// disconnect by itself.
export function watchFiles(target: Target): () => void {
  const scope = fileScope(target);
  void window.bkb.sqliteFiles({ scope, operation: 'watch' }).catch(() => undefined);
  return () => void window.bkb.sqliteFiles({ scope, operation: 'unwatch' }).catch(() => undefined);
}

export function clearFiles(target: Target): Promise<unknown> {
  return window.bkb.sqliteFiles({ scope: fileScope(target), operation: 'clear' });
}
