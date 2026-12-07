import { useEffect, useRef, useState } from 'react';
import type { SqliteCell, Target } from '@bkb/protocol';
import { readerFor } from './sqlite-reads';
import { readRows } from './sqlite-pages';
import type { SqliteDatabase } from './sqlite-model';
import { operationError } from './use-agent';

// Rows read by themselves before the tool stops and says the table has more.
export const SQLITE_ROW_CAP = 1000;

export type RowsState =
  | { status: 'loading' }
  | { status: 'failed'; reason: string }
  | {
      status: 'ready';
      columns: string[];
      rows: SqliteCell[][];
      more: boolean;
      // More pages are still being read.
      reading: boolean;
    };

// The rows of one table, every page up to SQLITE_ROW_CAP. The first read shows each page as it
// arrives; a refresh keeps the rows on screen until the new ones are complete, so the selection
// and the scroll position stay.
export function useSqliteRows(
  target: Target | undefined,
  database: SqliteDatabase | undefined,
  table: string,
  refresh: string,
): RowsState {
  const [state, setState] = useState<RowsState>({ status: 'loading' });
  const generation = useRef(0);
  const source = target && database ? readerFor(target, database) : undefined;
  const reader = useRef(source);
  reader.current = source;
  const identity = database?.id + ':' + table;
  const shown = useRef('');
  useEffect(() => {
    const current = reader.current;
    if (!current || !table) return;
    const run = ++generation.current;
    const cancelled = (): boolean => run !== generation.current;
    const first = shown.current !== identity;
    if (first) setState({ status: 'loading' });
    readRows(
      current,
      table,
      SQLITE_ROW_CAP,
      (read) => {
        if (first && !cancelled()) setState({ status: 'ready', ...read, reading: true });
      },
      cancelled,
    ).then(
      (read) => {
        if (cancelled()) return;
        shown.current = identity;
        setState({ status: 'ready', ...read, reading: false });
      },
      (failure: unknown) => {
        if (!cancelled()) setState({ status: 'failed', reason: operationError(failure) });
      },
    );
  }, [identity, table, refresh]);
  return state;
}
