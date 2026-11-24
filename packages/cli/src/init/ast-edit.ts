import { parse, parseExpressionAt } from 'acorn';
import type { ArrayExpression, Expression, ObjectExpression, Program } from 'acorn';

// Edits are text splices at AST positions, so a file keeps its formatting and comments.

export type Quote = "'" | '"';

export function parseScript(source: string, sourceType: 'script' | 'module'): Program | undefined {
  try {
    return parse(source, { ecmaVersion: 'latest', sourceType, allowHashBang: true });
  } catch {
    return undefined;
  }
}

// A JSON or JSON5 document (comments allowed, as Babel accepts in .babelrc) as one expression.
export function parseJsonDocument(source: string): Expression | undefined {
  try {
    return parseExpressionAt(source, 0, { ecmaVersion: 'latest' });
  } catch {
    return undefined;
  }
}

export function propertyName(node: ObjectExpression['properties'][number]): string | undefined {
  if (node.type !== 'Property' || node.computed) return undefined;
  if (node.key.type === 'Identifier') return node.key.name;
  return node.key.type === 'Literal' && typeof node.key.value === 'string'
    ? node.key.value
    : undefined;
}

export function findProperty(object: ObjectExpression, name: string): Expression | undefined {
  for (const property of object.properties)
    if (property.type === 'Property' && propertyName(property) === name) return property.value;
  return undefined;
}

export function detectQuote(source: string, fallback: Quote): Quote {
  const match = /(['"])(?:[^'"\\\n]|\\.)*\1/.exec(source);
  return match?.[1] === "'" || match?.[1] === '"' ? match[1] : fallback;
}

function lineIndent(source: string, position: number): string {
  const lineStart = source.lastIndexOf('\n', position - 1) + 1;
  return /^[ \t]*/.exec(source.slice(lineStart, position))?.[0] ?? '';
}

function spansLines(source: string, from: number, to: number): boolean {
  return source.slice(from, to).includes('\n');
}

// Position just after a comma that follows `end` (a trailing comma), or undefined.
function trailingComma(source: string, end: number): number | undefined {
  const rest = /^\s*,/.exec(source.slice(end));
  return rest ? end + rest[0].length : undefined;
}

interface Container {
  start: number;
  end: number;
  items: Array<{ start: number; end: number }>;
}

// Appends `text` as the last item of an array or object, matching its line layout.
function appendItem(source: string, container: Container, text: string): string {
  const last = container.items[container.items.length - 1];
  if (!last) return splice(source, container.start + 1, `${text}`);
  const comma = trailingComma(source, last.end);
  if (!spansLines(source, container.start, last.start)) {
    return comma ? splice(source, comma, ` ${text},`) : splice(source, last.end, `, ${text}`);
  }
  const indent = lineIndent(source, last.start);
  return comma
    ? splice(source, comma, `\n${indent}${text},`)
    : splice(source, last.end, `,\n${indent}${text}`);
}

function splice(source: string, position: number, insert: string): string {
  return source.slice(0, position) + insert + source.slice(position);
}

export function appendArrayElement(source: string, array: ArrayExpression, text: string): string {
  const items = array.elements.flatMap((element) => (element ? [element] : []));
  return appendItem(source, { start: array.start, end: array.end, items }, text);
}

export function appendProperty(source: string, object: ObjectExpression, text: string): string {
  const padded = object.properties.length === 0 ? ` ${text} ` : text;
  return appendItem(
    source,
    { start: object.start, end: object.end, items: object.properties },
    padded,
  );
}

// Replaces the source text of one node, such as the value of "main".
export function replaceNode(source: string, node: Expression, text: string): string {
  return source.slice(0, node.start) + text + source.slice(node.end);
}
