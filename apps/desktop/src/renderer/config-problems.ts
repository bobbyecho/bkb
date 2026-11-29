import { configIssues, describeIssue } from '@bkb/protocol/bkb-config-schema';
import { parser } from '@lezer/json';

export interface ConfigProblem {
  // Offsets in the text the problem points at.
  from: number;
  to: number;
  line: number;
  message: string;
}

const lineAt = (text: string, offset: number): number => text.slice(0, offset).split('\n').length;

// Where the text stops being JSON: the first error the syntax tree holds. The parser's own
// message rarely says where.
function syntaxOffset(text: string): number {
  let at = 0;
  let found = false;
  parser.parse(text).iterate({
    enter: (node) => {
      if (found) return false;
      if (!node.type.isError) return undefined;
      found = true;
      at = node.from;
      return false;
    },
  });
  return Math.min(at, Math.max(text.length - 1, 0));
}

function skipSpace(text: string, from: number): number {
  let at = from;
  while (at < text.length && /\s/.test(text.charAt(at))) at += 1;
  return at;
}

// The end of the JSON value that starts at `from`.
function skipValue(text: string, from: number): number {
  const first = text.charAt(from);
  if (first === '"') {
    let at = from + 1;
    while (at < text.length && text.charAt(at) !== '"') at += text.charAt(at) === '\\' ? 2 : 1;
    return Math.min(at + 1, text.length);
  }
  if (first === '{' || first === '[') {
    let depth = 0;
    let at = from;
    while (at < text.length) {
      const char = text.charAt(at);
      if (char === '"') at = skipValue(text, at) - 1;
      else if (char === '{' || char === '[') depth += 1;
      else if (char === '}' || char === ']') depth -= 1;
      at += 1;
      if (depth === 0) break;
    }
    return at;
  }
  let at = from;
  while (at < text.length && !/[\s,}\]]/.test(text.charAt(at))) at += 1;
  return at;
}

// The member of an object or array `value` starts at, with the start of its key and value.
function members(text: string, from: number): { key: string; start: number; value: number }[] {
  const open = text.charAt(from);
  const found: { key: string; start: number; value: number }[] = [];
  let at = skipSpace(text, from + 1);
  while (at < text.length && text.charAt(at) !== '}' && text.charAt(at) !== ']') {
    const start = at;
    let key = String(found.length);
    if (open === '{') {
      const end = skipValue(text, at);
      key = text.slice(at + 1, end - 1);
      at = skipSpace(text, end);
      if (text.charAt(at) !== ':') break;
      at = skipSpace(text, at + 1);
    }
    found.push({ key, start, value: at });
    at = skipSpace(text, skipValue(text, at));
    if (text.charAt(at) === ',') at = skipSpace(text, at + 1);
  }
  return found;
}

// The text range of the member `path` names, from its key to the end of its value; the whole
// first line when the path does not exist in the text.
function locate(text: string, path: (string | number)[]): { from: number; to: number } {
  let value = skipSpace(text, 0);
  let from = value;
  for (const part of path) {
    const member = members(text, value).find((entry) => entry.key === String(part));
    if (!member) break;
    from = member.start;
    value = member.value;
  }
  return { from, to: skipValue(text, value) };
}

// What is wrong with the text of bkb.config.json: it is not JSON, it is not an object, or a
// value breaks the schema. The same rules the agent applies before it writes the file.
export function configProblems(text: string): ConfigProblem[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const from = syntaxOffset(text);
    const reason = message
      .replace(/ in JSON at position[\s\S]*$/, '')
      .replace(/, \.{0,3}"[\s\S]*" is not valid JSON$/, '');
    return [
      { from, to: Math.min(from + 1, text.length), line: lineAt(text, from), message: reason },
    ];
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return [{ from: 0, to: text.length, line: 1, message: 'The file must be a JSON object.' }];
  return configIssues(value).map((issue) => {
    const range = locate(text, issue.path);
    return { ...range, line: lineAt(text, range.from), message: describeIssue(issue) };
  });
}
