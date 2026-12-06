import type { SqliteRows } from './types';

// Helpers the adapters share to replace a library's methods and read what it returns.

export type Method = (this: unknown, ...args: unknown[]) => unknown;

// Text for any value a library hands over. A value's own `toString` may throw.
export function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  try {
    return (value as { toString: () => string }).toString();
  } catch {
    return '[value without a text form]';
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return (typeof value === 'object' || typeof value === 'function') && value !== null;
}

// A property of a library value, or undefined when it is missing or its getter throws.
export function field(value: unknown, key: string): unknown {
  if (!isObject(value)) return undefined;
  try {
    return value[key];
  } catch {
    return undefined;
  }
}

// Replaces `target[name]` with `wrap(original)` when it is a function, and returns the undo.
// The undo leaves the property alone if something else replaced it since.
export function patchMethod(
  target: unknown,
  name: string,
  wrap: (original: Method) => Method,
): () => void {
  const original = field(target, name);
  if (!isObject(target) || typeof original !== 'function') return () => undefined;
  const wrapped = wrap(original as Method);
  try {
    target[name] = wrapped;
  } catch {
    return () => undefined;
  }
  return () => {
    if (target[name] === wrapped) target[name] = original;
  };
}

export function undoAll(undos: Array<() => void>): () => void {
  return () => {
    for (const undo of undos.slice().reverse()) undo();
  };
}

// The parameters of a variadic call (`runAsync(sql, a, b)` or `runAsync(sql, [a, b])`) as one
// value, or undefined when there were none.
export function paramsOf(rest: unknown[]): unknown {
  if (rest.length === 0) return undefined;
  return rest.length === 1 ? rest[0] : rest;
}

export function rowCount(value: unknown): number | null {
  return Array.isArray(value) ? value.length : null;
}

// Rows given as objects keyed by column, turned into arrays. `columns` comes from the library
// when it says; else from the first row, which an empty result does not have.
export function rowsFromObjects(objects: unknown[], columns?: unknown): SqliteRows {
  const names =
    Array.isArray(columns) && columns.every((name) => typeof name === 'string')
      ? columns
      : isObject(objects[0])
        ? Object.keys(objects[0])
        : [];
  return {
    columns: names,
    rows: objects.map((row) => names.map((name) => field(row, name))),
  };
}
