import type { JsonValue } from '@bkb/protocol';
const sensitive = /authorization|cookie|password|passwd|secret|token|api[-_]?key|credential/i;
export function redactText(text: string): string {
  if (
    /\b(?:Bearer|Basic)\s+\S+|\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.|(?:authorization|cookie|password|passwd|secret|token|api[-_]?key|credential)["']?\s*[=:]/i.test(
      text,
    )
  )
    return '[redacted]';
  return text.replace(/https?:\/\/[^\s<>"']+/gi, (value) => {
    try {
      const url = new URL(value);
      let changed = false;
      if (url.username || url.password) {
        url.username = '';
        url.password = '';
        changed = true;
      }
      for (const key of [...url.searchParams.keys()]) {
        if (!sensitive.test(key)) continue;
        url.searchParams.set(key, '[redacted]');
        changed = true;
      }
      return changed ? url.toString() : value;
    } catch {
      return value;
    }
  });
}
export function redactPayload(payload: JsonValue, depth = 0): JsonValue {
  if (depth > 32) return '[nesting limit]';
  if (typeof payload === 'string') return redactText(payload);
  if (Array.isArray(payload)) return payload.map((value) => redactPayload(value, depth + 1));
  if (typeof payload !== 'object' || payload === null) return payload;
  const result: Record<string, JsonValue> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
    result[key] = sensitive.test(key) ? '[redacted]' : redactPayload(value, depth + 1);
  }
  return result;
}

export function redactTags(tags: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(tags).map(([key, value]) => [
      key,
      sensitive.test(key) ? '[redacted]' : redactText(value),
    ]),
  );
}
