// A light colouring for the few snippets BKB shows (shell, JavaScript config): strings and
// comments only. Everything else stays plain, so a wrong guess can never hide code.
export type TokenKind = 'plain' | 'string' | 'comment';
export interface Token {
  kind: TokenKind;
  text: string;
}

const PATTERN = /(\/\/.*$)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;

export function highlightLine(line: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const match of line.matchAll(PATTERN)) {
    const start = match.index;
    if (start > last) tokens.push({ kind: 'plain', text: line.slice(last, start) });
    tokens.push({ kind: match[1] ? 'comment' : 'string', text: match[0] });
    last = start + match[0].length;
  }
  if (last < line.length) tokens.push({ kind: 'plain', text: line.slice(last) });
  return tokens;
}
