const MAX_DEPTH = 4;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// A store's state without its actions: functions are dropped at every level of plain objects
// and arrays (to four levels), so the tree the desktop shows is the data, not the methods. Only
// own data properties are read; a getter is skipped rather than run.
export function withoutFunctions(value: unknown, depth = 0): unknown {
  if (depth >= MAX_DEPTH) return value;
  if (Array.isArray(value)) return value.map((item) => withoutFunctions(item, depth + 1));
  if (!isPlainRecord(value)) return value;
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor) || typeof descriptor.value === 'function') continue;
    copy[key] = withoutFunctions(descriptor.value, depth + 1);
  }
  return copy;
}
