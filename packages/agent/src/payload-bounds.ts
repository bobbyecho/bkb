import type { JsonValue } from '@bkb/protocol';

// A log payload as the agent keeps it: values are shown as the app sent them (development data,
// nothing is redacted), but nesting is bounded and prototype keys are dropped.
export function boundedPayload(payload: JsonValue, depth = 0): JsonValue {
  if (depth > 32) return '[nesting limit]';
  if (Array.isArray(payload)) return payload.map((value) => boundedPayload(value, depth + 1));
  if (typeof payload !== 'object' || payload === null) return payload;
  const result: Record<string, JsonValue> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
    result[key] = boundedPayload(value, depth + 1);
  }
  return result;
}
