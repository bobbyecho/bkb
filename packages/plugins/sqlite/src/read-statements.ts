// The only statements BKB runs on the app's connections. Each is built here from a table name
// that was first found in sqlite_master, and the name is quoted as an identifier, so a read can
// never write. `sqlite_master` is used rather than its newer alias `sqlite_schema` (SQLite
// 3.33), because Android's system SQLite can be older.

export type ReadParameter = string | number;

export interface BkbReadStatement {
  readonly sql: string;
  readonly params: ReadParameter[];
}

// A SQL identifier in double quotes, with every quote inside doubled.
export function quoteIdentifier(name: string): string {
  return '"' + name.replace(/"/g, '""') + '"';
}

const SCHEMA_COLUMNS = "SELECT name, type, sql FROM sqlite_master WHERE type IN ('table', 'view')";

export function listTablesStatement(limit: number): BkbReadStatement {
  return {
    sql: SCHEMA_COLUMNS + " AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name LIMIT ?",
    params: [limit],
  };
}

export function findTableStatement(table: string): BkbReadStatement {
  return { sql: SCHEMA_COLUMNS + ' AND name = ?', params: [table] };
}

export function tableInfoStatement(table: string): BkbReadStatement {
  return { sql: 'PRAGMA table_info(' + quoteIdentifier(table) + ')', params: [] };
}

export function indexListStatement(table: string): BkbReadStatement {
  return { sql: 'PRAGMA index_list(' + quoteIdentifier(table) + ')', params: [] };
}

export function countRowsStatement(table: string): BkbReadStatement {
  return { sql: 'SELECT count(*) FROM ' + quoteIdentifier(table), params: [] };
}

// A page of rows in a stable order: by rowid, by the primary key for a WITHOUT ROWID table, and
// in the view's own order for a view (it has neither).
export function pageRowsStatement(
  table: string,
  order: 'rowid' | string[] | null,
  limit: number,
  offset: number,
): BkbReadStatement {
  const orderBy =
    order === 'rowid'
      ? ' ORDER BY rowid'
      : order && order.length
        ? ' ORDER BY ' + order.map(quoteIdentifier).join(', ')
        : '';
  return {
    sql: 'SELECT * FROM ' + quoteIdentifier(table) + orderBy + ' LIMIT ? OFFSET ?',
    params: [limit, offset],
  };
}
