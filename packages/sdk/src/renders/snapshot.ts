import type {
  RenderCategory,
  RenderSource,
  RenderChange,
} from '../../../protocol/src/renders-provider';
import { read, entries, object } from './access';
import { sameValue, referenceOnly } from './values';
import type { RenderValues } from './values';
import type { SavedValue } from './values';
import type { RenderBackend } from './backend';
export interface RenderSnapshot {
  fields: Map<string, { category: RenderCategory; field: string; value: SavedValue }>;
  partial: boolean;
  source?: RenderSource | undefined;
}
export function snapshot(
  fiber: unknown,
  backend: RenderBackend,
  values: RenderValues,
): RenderSnapshot {
  const result: RenderSnapshot = { fields: new Map(), partial: false, source: source(fiber) };
  addFields(result, 'props', read(fiber, 'memoizedProps'), values);
  if (read(fiber, 'tag') === 1) addFields(result, 'state', read(fiber, 'memoizedState'), values);
  else addHooks(result, read(fiber, 'memoizedState'), values);
  let context = read(read(fiber, 'dependencies'), 'firstContext');
  const seen = new Set<unknown>();
  for (let index = 0; object(context) && !seen.has(context) && index < 8; index++) {
    seen.add(context);
    if (backend.contextValues)
      addValue(result, 'context', 'context[' + index + ']', context, 'memoizedValue', values);
    else result.partial = true;
    context = read(context, 'next');
  }
  if (context) result.partial = true;
  return result;
}
function addFields(
  result: RenderSnapshot,
  category: RenderCategory,
  container: unknown,
  values: RenderValues,
): void {
  const keys = entries(container);
  if (keys.length > 20) result.partial = true;
  for (const key of keys.slice(0, 20)) {
    if (key.length > 128) {
      result.partial = true;
      continue;
    }
    if (['__bkbSource', '__source', '__self'].indexOf(key) >= 0) continue;
    addValue(result, category, key, container, key, values);
  }
}
function addValue(
  result: RenderSnapshot,
  category: RenderCategory,
  field: string,
  container: unknown,
  key: string,
  values: RenderValues,
): void {
  const value = values.save(container, key);
  if (value.preview.status !== 'available') result.partial = true;
  result.fields.set(category + ':' + field, { category, field, value });
}
function addHooks(result: RenderSnapshot, first: unknown, values: RenderValues): void {
  let hook = first;
  const seen = new Set<unknown>();
  for (let index = 0; object(hook) && !seen.has(hook) && index < 20; index++) {
    seen.add(hook);
    if (typeof read(read(hook, 'queue'), 'dispatch') === 'function')
      addValue(result, 'hooks', 'hook[' + index + ']', hook, 'memoizedState', values);
    else if (
      object(read(hook, 'queue')) &&
      typeof read(read(hook, 'queue'), 'getSnapshot') === 'function'
    )
      addValue(result, 'hooks', 'external-store[' + index + ']', hook, 'memoizedState', values);
    else result.partial = true;
    hook = read(hook, 'next');
  }
  if (hook) result.partial = true;
}
function source(fiber: unknown): RenderSource | undefined {
  const metadata = read(read(fiber, 'memoizedProps'), '__bkbSource');
  const value = metadata ?? read(fiber, '_debugSource');
  const file = read(value, 'file') ?? read(value, 'fileName');
  const line = read(value, 'line') ?? read(value, 'lineNumber');
  const column = read(value, 'column') ?? read(value, 'columnNumber') ?? 1;
  if (
    typeof file === 'string' &&
    file.length <= 4096 &&
    typeof line === 'number' &&
    line > 0 &&
    typeof column === 'number' &&
    column > 0
  )
    return { file, line, column, basis: metadata ? 'babel-metadata' : 'react-debug-source' };
  return undefined;
}
export function changes(before: RenderSnapshot, after: RenderSnapshot): RenderChange[] {
  const result: RenderChange[] = [];
  const keys = new Set([...before.fields.keys(), ...after.fields.keys()]);
  for (const key of keys) {
    const previous = before.fields.get(key),
      next = after.fields.get(key);
    if (
      previous &&
      next &&
      [previous.value.preview.status, next.value.preview.status].some(
        (status) => status === 'unavailable' || status === 'omitted',
      )
    )
      continue;
    if (previous && next && sameValue(previous.value, next.value)) continue;
    const field = next ?? previous;
    if (!field) continue;
    result.push({
      category: field.category,
      field: field.field.slice(0, 128),
      comparison:
        previous && next && referenceOnly(previous.value, next.value)
          ? 'reference-only'
          : 'value-changed',
      before: previous?.value.preview ?? { status: 'omitted', reason: 'Field absent' },
      after: next?.value.preview ?? { status: 'omitted', reason: 'Field absent' },
    });
    if (result.length >= 10) break;
  }
  return result;
}
