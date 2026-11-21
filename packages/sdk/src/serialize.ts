import type { JsonValue } from './types';

const sensitiveKey = /authorization|cookie|password|passwd|secret|token|api[-_]?key|credential/i;

function visit(
  value: unknown,
  seen: Set<object>,
  depth: number,
  budget: { nodes: number; characters: number },
): JsonValue {
  if (--budget.nodes < 0) return '[size limit]';
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const length = Math.max(0, Math.min(4000, budget.characters));
    budget.characters -= Math.min(value.length, length);
    return value.length > length ? value.slice(0, length) + '[truncated]' : value;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint' || typeof value === 'symbol') return String(value);
  if (typeof value !== 'object') return `[${typeof value}]`;
  if (depth >= 5) return '[depth limit]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  try {
    if (value instanceof Error)
      return visit(
        {
          name: errorField(value, 'name') || 'Error',
          message: errorField(value, 'message'),
          stack: errorField(value, 'stack'),
        },
        seen,
        depth + 1,
        budget,
      );
    if (Array.isArray(value)) return visitArray(value, seen, depth, budget);
    const result: { [key: string]: JsonValue } = {};
    const keys = Object.keys(value);
    for (const key of keys.slice(0, 50)) {
      if (budget.nodes <= 0) {
        result['[truncated]'] = '[size limit]';
        break;
      }
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      try {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        result[key.slice(0, 128)] = sensitiveKey.test(key)
          ? '[redacted]'
          : descriptor && 'value' in descriptor
            ? visit(descriptor.value, seen, depth + 1, budget)
            : '[unavailable]';
      } catch {
        result[key.slice(0, 128)] = '[unavailable]';
      }
    }
    if (keys.length > 50) result['[truncated]'] = '[property limit]';
    return result;
  } finally {
    seen.delete(value);
  }
}

export function serialize(value: unknown): JsonValue {
  try {
    const result = visit(value, new Set(), 0, { nodes: 200, characters: 12000 });
    const encoded = JSON.stringify(result);
    return encoded.length <= 16000 ? result : { truncated: true, preview: encoded.slice(0, 4000) };
  } catch {
    return '[unserializable]';
  }
}

function errorField(value: Error, key: string): string {
  const descriptor =
    Object.getOwnPropertyDescriptor(value, key) ??
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(value), key);
  const field: unknown = descriptor && 'value' in descriptor ? descriptor.value : '';
  return typeof field === 'string' ? field.slice(0, 4000) : '';
}

function visitArray(
  value: unknown[],
  seen: Set<object>,
  depth: number,
  budget: { nodes: number; characters: number },
): JsonValue[] {
  const result: JsonValue[] = [];
  for (let index = 0; index < Math.min(value.length, 100); index++) {
    if (budget.nodes <= 0) {
      result.push('[size limit]');
      break;
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    result.push(
      descriptor && 'value' in descriptor
        ? visit(descriptor.value, seen, depth + 1, budget)
        : '[unavailable]',
    );
  }
  if (value.length > 100) result.push('[array limit]');
  return result;
}
