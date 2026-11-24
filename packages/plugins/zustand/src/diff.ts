import { isSensitiveKey, previewValue } from '@bkb/core/preview';
import { clip } from './text';
import type { StateChange } from '../../../protocol/src/state-store-provider';

export const MAX_DIFF_DEPTH = 3;
// Twelve, not more: the serializer that carries an update keeps 200 nodes, and one change
// takes about eleven of them.
export const MAX_CHANGES_PER_UPDATE = 12;
const MAX_ARRAY_ITEMS = 100;
const MAX_PATH_CHARACTERS = 256;

export interface StateDiff {
  changes: StateChange[];
  omittedChanges: number;
}

interface Collector {
  changes: StateChange[];
  omittedChanges: number;
}

type Own = { found: true; value: unknown } | { found: false };

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// A data property only: a getter could run application code or throw, and functions are the
// store's actions, not its state.
function ownValue(container: object, key: string): Own {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(container, key);
    if (!descriptor || !('value' in descriptor) || typeof descriptor.value === 'function')
      return { found: false };
    return { found: true, value: descriptor.value };
  } catch {
    return { found: false };
  }
}

function objectPath(parent: string, key: string): string {
  const path = /^[A-Za-z_$][\w$]*$/.test(key)
    ? parent
      ? parent + '.' + key
      : key
    : parent + '[' + JSON.stringify(key) + ']';
  return clip(path, MAX_PATH_CHARACTERS);
}

function record(out: Collector, change: StateChange): void {
  if (out.changes.length < MAX_CHANGES_PER_UPDATE) out.changes.push(change);
  else out.omittedChanges += 1;
}

function leaf(out: Collector, path: string, key: string, before: Own, after: Own): void {
  if (before.found && after.found) {
    if (!Object.is(before.value, after.value))
      record(out, {
        path,
        kind: 'changed',
        before: previewValue(key, before.value),
        after: previewValue(key, after.value),
      });
  } else if (after.found)
    record(out, { path, kind: 'added', before: null, after: previewValue(key, after.value) });
  else if (before.found)
    record(out, { path, kind: 'removed', before: previewValue(key, before.value), after: null });
}

function keysOf(before: object, after: object): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => key !== '__proto__' && key !== 'constructor' && key !== 'prototype',
  );
}

function walk(
  out: Collector,
  before: Own,
  after: Own,
  path: string,
  key: string,
  depth: number,
): void {
  if (before.found && after.found && Object.is(before.value, after.value)) return;
  // A credential-like key is compared and shown as one withheld value, never opened.
  if (before.found && after.found && depth < MAX_DIFF_DEPTH && !isSensitiveKey(key)) {
    const b = before.value;
    const a = after.value;
    if (isRecord(b) && isRecord(a)) {
      for (const name of keysOf(b, a))
        walk(out, ownValue(b, name), ownValue(a, name), objectPath(path, name), name, depth + 1);
      return;
    }
    if (Array.isArray(b) && Array.isArray(a)) {
      const length = Math.min(Math.max(b.length, a.length), MAX_ARRAY_ITEMS);
      for (let index = 0; index < length; index++)
        walk(
          out,
          ownValue(b, String(index)),
          ownValue(a, String(index)),
          path + '[' + index + ']',
          String(index),
          depth + 1,
        );
      if (Math.max(b.length, a.length) > MAX_ARRAY_ITEMS) out.omittedChanges += 1;
      return;
    }
  }
  leaf(out, path, key, before, after);
}

// The paths that differ between two states, to three levels deep and at most twelve of them.
// Object keys and array indexes are compared one by one; anything deeper, or not a plain object
// or array, is compared by identity and shown as one changed value. Credential-like keys are
// withheld by the shared preview.
export function diffState(before: unknown, after: unknown): StateDiff {
  const out: Collector = { changes: [], omittedChanges: 0 };
  walk(out, { found: true, value: before }, { found: true, value: after }, '', 'state', 0);
  return out;
}
