import type { SqliteCell, SqliteResult } from '@bkb/protocol';

// Paging through a table with the reader of its database (sqlite-reads.ts).

export interface SqliteReader {
  schema: () => Promise<SqliteResult>;
  rows: (table: string, offset: number) => Promise<SqliteResult>;
}

export interface RowsRead {
  columns: string[];
  rows: SqliteCell[][];
  // The table has rows past what was read.
  more: boolean;
}

type Page = Extract<SqliteResult, { outcome: 'rows' }>;

export async function page(reader: SqliteReader, table: string, offset: number): Promise<Page> {
  const result = await reader.rows(table, offset);
  if (result.outcome === 'rows') return result;
  throw new Error(result.outcome === 'refused' ? result.reason : 'The app sent no rows.');
}

// Reads the table from its first row, page after page, until its end or `cap` rows. A page holds
// as many rows as fit one reply, so a wide table takes more pages than a narrow one; `onPage`
// sees what was read so far after each page. `cancelled` stops between pages.
export async function readRows(
  reader: SqliteReader,
  table: string,
  cap: number,
  onPage: (read: RowsRead) => void,
  cancelled: () => boolean,
): Promise<RowsRead> {
  let columns: string[] = [];
  let rows: SqliteCell[][] = [];
  let nextOffset: number | null = 0;
  let cut = false;
  while (nextOffset !== null && rows.length < cap && !cancelled()) {
    const result: Page = await page(reader, table, nextOffset);
    columns = result.columns;
    const joined = [...rows, ...result.rows];
    cut = joined.length > cap;
    rows = joined.slice(0, cap);
    nextOffset = result.nextOffset;
    if (nextOffset !== null && rows.length < cap) onPage({ columns, rows, more: true });
  }
  return { columns, rows, more: cut || nextOffset !== null };
}
