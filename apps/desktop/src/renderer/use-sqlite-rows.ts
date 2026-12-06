import { useCallback, useEffect, useRef, useState } from 'react';
import type { Target } from '@bkb/protocol';
import { readerFor } from './sqlite-reads';
import { page, reread } from './sqlite-pages';
import type { RowsState } from './sqlite-pages';
import type { SqliteDatabase } from './sqlite-model';
import { operationError } from './use-agent';

function failed(failure: unknown): RowsState {
  return { status: 'failed', reason: operationError(failure) };
}

// The rows of one table in pages of SQLITE_PAGE_ROWS, following `nextOffset`.
export function useSqliteRows(
  target: Target | undefined,
  database: SqliteDatabase | undefined,
  table: string,
  refresh: string,
): { state: RowsState; loadMore: () => void } {
  const [state, setState] = useState<RowsState>({ status: 'loading' });
  const generation = useRef(0);
  const shown = useRef(0);
  const source = target && database ? readerFor(target, database) : undefined;
  const reader = useRef(source);
  reader.current = source;
  const identity = database?.id + ':' + table;
  const apply = useCallback((run: number, next: RowsState) => {
    if (run !== generation.current) return;
    if (next.status === 'ready') shown.current = next.rows.length;
    setState(next);
  }, []);
  useEffect(() => {
    shown.current = 0;
    setState({ status: 'loading' });
  }, [identity]);
  useEffect(() => {
    const current = reader.current;
    if (!current || !table) return;
    const run = ++generation.current;
    reread(current, table, shown.current).then(
      (next) => apply(run, next),
      (failure: unknown) => apply(run, failed(failure)),
    );
  }, [identity, table, refresh, apply]);
  const loadMore = (): void => {
    const current = reader.current;
    if (!current || state.status !== 'ready' || state.nextOffset === null) return;
    const run = ++generation.current;
    const before = state;
    page(current, table, state.nextOffset).then(
      (result) =>
        apply(run, {
          ...before,
          rows: [...before.rows, ...result.rows],
          nextOffset: result.nextOffset,
        }),
      (failure: unknown) => apply(run, failed(failure)),
    );
  };
  return { state, loadMore };
}
