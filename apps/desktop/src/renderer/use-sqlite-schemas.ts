import { useEffect, useRef, useState } from 'react';
import type { SqliteResult, SqliteTable, Target } from '@bkb/protocol';
import { readerFor } from './sqlite-reads';
import type { SqliteDatabase } from './sqlite-model';
import { operationError } from './use-agent';

export type SchemaState =
  | { status: 'loading' }
  | { status: 'ready'; tables: SqliteTable[]; truncated: boolean }
  | { status: 'failed'; reason: string };

function schemaState(result: SqliteResult): SchemaState {
  if (result.outcome === 'schema')
    return { status: 'ready', tables: result.tables, truncated: result.truncated };
  if (result.outcome === 'refused') return { status: 'failed', reason: result.reason };
  return { status: 'failed', reason: 'The app answered with something other than a schema.' };
}

// The tables of every listed database, read one database at a time (the app takes a few
// requests at once) and read again when its refresh key moves. A refresh keeps the tables
// already shown until the new ones arrive.
export function useSqliteSchemas(
  target: Target | undefined,
  databases: SqliteDatabase[],
  keys: Map<string, string>,
): Map<string, SchemaState> {
  const [loaded, setLoaded] = useState(new Map<string, { key: string; state: SchemaState }>());
  const requested = useRef(new Map<string, string>());
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    if (!target) return;
    for (const database of databases) {
      const key = keys.get(database.id) ?? '';
      if (database.source === 'file' && !database.file.readable) continue;
      if (requested.current.get(database.id) === key) continue;
      requested.current.set(database.id, key);
      queue.current = queue.current.then(async () => {
        const state = await readerFor(target, database)
          .schema()
          .then(schemaState, (failure: unknown) => ({
            status: 'failed' as const,
            reason: operationError(failure),
          }));
        setLoaded((previous) => new Map(previous).set(database.id, { key, state }));
      });
    }
  }, [target, databases, keys]);
  const states = new Map<string, SchemaState>();
  for (const database of databases)
    states.set(database.id, loaded.get(database.id)?.state ?? { status: 'loading' });
  return states;
}
