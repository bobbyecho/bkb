import { SQLITE_PAGE_ROWS } from '@bkb/protocol';
import type { SqliteCell, SqliteResult } from '@bkb/protocol';

// Paging through a table with the reader of its database (sqlite-reads.ts).

export interface SqliteReader {
  schema: () => Promise<SqliteResult>;
  rows: (table: string, offset: number) => Promise<SqliteResult>;
}

export type RowsState =
  | { status: 'loading' }
  | { status: 'failed'; reason: string }
  | { status: 'ready'; columns: string[]; rows: SqliteCell[][]; nextOffset: number | null };

type Page = Extract<SqliteResult, { outcome: 'rows' }>;

export async function page(reader: SqliteReader, table: string, offset: number): Promise<Page> {
  const result = await reader.rows(table, offset);
  if (result.outcome === 'rows') return result;
  throw new Error(result.outcome === 'refused' ? result.reason : 'The app sent no rows.');
}

// Reads again every page already shown, so a refresh keeps the rows, the selection and the
// scroll position the reader had.
export async function reread(
  reader: SqliteReader,
  table: string,
  shown: number,
): Promise<RowsState> {
  const pages = Math.max(1, Math.ceil(shown / SQLITE_PAGE_ROWS));
  let columns: string[] = [];
  let rows: SqliteCell[][] = [];
  let nextOffset: number | null = 0;
  for (let index = 0; index < pages && nextOffset !== null; index += 1) {
    const result = await page(reader, table, nextOffset);
    columns = result.columns;
    rows = [...rows, ...result.rows];
    nextOffset = result.nextOffset;
  }
  return { status: 'ready', columns, rows, nextOffset };
}
