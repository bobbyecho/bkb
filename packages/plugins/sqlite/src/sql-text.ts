// What BKB reads from the text of a statement the app ran: whether it writes, and whether it
// opens or ends a transaction. Comments are skipped; string contents are not parsed.

const COMMENTS = /--[^\n]*|\/\*[\s\S]*?(\*\/|$)/g;
const WRITE_AT_START = /(^|;)\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/i;
// A common table expression that ends in a write: `WITH t AS (...) DELETE FROM ...`.
const WRITE_AFTER_WITH = /^\s*WITH\b[\s\S]*\b(INSERT|UPDATE|DELETE|REPLACE)\b/i;

function withoutComments(sql: string): string {
  return sql.replace(COMMENTS, ' ');
}

// INSERT, UPDATE, DELETE, REPLACE and DDL, at the start of any statement in the text.
export function writesData(sql: string): boolean {
  const text = withoutComments(sql);
  return WRITE_AT_START.test(text) || WRITE_AFTER_WITH.test(text);
}

export type TransactionStep = 'begin' | 'end' | null;

// BEGIN opens a transaction; COMMIT, END and ROLLBACK (but not ROLLBACK TO a savepoint) end it.
export function transactionStep(sql: string): TransactionStep {
  const text = withoutComments(sql).trim();
  if (/^BEGIN\b/i.test(text)) return 'begin';
  if (/^(COMMIT|END)\b/i.test(text)) return 'end';
  if (/^ROLLBACK\b/i.test(text) && !/^ROLLBACK\s+(TRANSACTION\s+)?TO\b/i.test(text)) return 'end';
  return null;
}
