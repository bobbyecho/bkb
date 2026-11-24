// A query key printed the way it is written in code: ['todos', { page: 2 }]. Bounded in depth,
// width and length, because keys can embed large objects.

const MAX_DEPTH = 4;
const MAX_ITEMS = 8;
const MAX_CHARACTERS = 200;

function quote(text: string): string {
  const clipped = text.length > 60 ? text.slice(0, 60) + '…' : text;
  return "'" + clipped.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'";
}

function propertyName(name: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : quote(name);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function scalar(value: unknown): string {
  if (typeof value === 'string') return quote(value);
  if (value === null || typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  if (value === undefined) return 'undefined';
  if (typeof value === 'bigint') return String(value) + 'n';
  if (typeof value === 'function') return '[Function]';
  return '[' + typeof value + ']';
}

function list(items: string[], total: number, open: string, close: string): string {
  const more = total > items.length ? ['…'] : [];
  if (!items.length && !more.length) return open + close;
  const body = [...items, ...more].join(', ');
  return open === '{' ? '{ ' + body + ' }' : open + body + close;
}

function render(value: unknown, depth: number, seen: Set<object>): string {
  if (typeof value !== 'object' || value === null) return scalar(value);
  if (seen.has(value)) return '[Circular]';
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? '[…]' : '{…}';
  seen.add(value);
  try {
    if (Array.isArray(value))
      return list(
        value.slice(0, MAX_ITEMS).map((item) => render(item, depth + 1, seen)),
        value.length,
        '[',
        ']',
      );
    if (!isRecord(value)) return '[object]';
    const names = Object.keys(value);
    return list(
      names
        .slice(0, MAX_ITEMS)
        .map((name) => propertyName(name) + ': ' + render(value[name], depth + 1, seen)),
      names.length,
      '{',
      '}',
    );
  } finally {
    seen.delete(value);
  }
}

export function formatQueryKey(key: unknown): string {
  let text: string;
  try {
    text = render(key, 0, new Set());
  } catch {
    return '[unreadable key]';
  }
  return text.length > MAX_CHARACTERS ? text.slice(0, MAX_CHARACTERS - 1) + '…' : text;
}
