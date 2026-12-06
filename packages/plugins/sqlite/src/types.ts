import type { BkbReadStatement } from './read-statements';

// The adapter contract (docs/SQLITE-PLAN.md section 5). An adapter patches one driver so that
// every statement the app runs is reported, and gives BKB read access through each connection
// the app opened. Adapters never import their library: the Babel plugin finds it and hands the
// loaded module to `install`.

export interface SqliteRows {
  columns: string[];
  rows: unknown[][];
}

// Runs one statement BKB built (read-statements.ts) on the app's connection, without reporting
// it as a statement of the app.
export type SqliteReader = (statement: BkbReadStatement) => Promise<SqliteRows>;

export interface ConnectionHandle {
  readonly connectionId: string;
  readonly library: string;
  readonly name: string;
  readonly read: SqliteReader;
  // The transaction a BEGIN on this connection opened, until COMMIT, END or ROLLBACK.
  openTransaction: string | null;
}

export interface StatementCall {
  sql: unknown;
  // The parameters as the app passed them; undefined when it passed none.
  params?: unknown;
  // The library method the app called: 'runAsync', 'execute', 'executeSql'.
  method: string;
  // Set by an adapter that knows the transaction itself (react-native-sqlite-storage). Left
  // undefined, the transaction follows the BEGIN and COMMIT statements on the connection.
  transactionId?: string | null;
}

export interface StatementOutcome {
  rows?: unknown;
  changes?: unknown;
  lastInsertRowId?: unknown;
}

// Reads the counts from what a call returned.
export type Summarize = (result: unknown) => StatementOutcome;

export interface StartedStatement {
  connection: ConnectionHandle;
  statementId: string;
  sql: string;
  sqlTruncated: boolean;
  params: unknown;
  hasParams: boolean;
  method: string;
  startedAt: number;
  clock: number;
  transactionId: string | null;
}

// What an adapter reports with. Nothing here throws into the app: a failure is counted as a
// dropped event.
export interface SqliteCapture {
  opened: (name: string, read: SqliteReader) => ConnectionHandle;
  closed: (connection: ConnectionHandle) => void;
  // For a library that reports results through callbacks: begin when the statement is sent,
  // end when its callback runs.
  begin: (connection: ConnectionHandle, call: StatementCall) => StartedStatement | null;
  end: (
    started: StartedStatement | null,
    outcome: StatementOutcome | null,
    error?: unknown,
  ) => void;
  // Runs the app's call and reports it. A promise result is reported when it settles (and
  // `summarize` gets its value); the app gets a promise that settles the same way.
  observe: <T>(
    connection: ConnectionHandle,
    call: StatementCall,
    run: () => T,
    summarize: Summarize,
  ) => T;
  newTransactionId: () => string;
  failed: () => void;
  // The connections of this library that are open now.
  connections: () => ConnectionHandle[];
}

export interface SqliteAdapter {
  package: string;
  supports: (version: string) => boolean;
  // Patches the library; returns the undo.
  install: (module: unknown, capture: SqliteCapture) => () => void;
}
