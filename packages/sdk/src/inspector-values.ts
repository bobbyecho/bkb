import { InspectorUnavailable } from './inspector-error';
import { serialize } from './serialize';
import type { InspectorSelection, InspectorSource } from '../../protocol/src/inspector-provider';
export function nativeProperty(value: unknown, key: string): unknown {
  return value && (typeof value === 'object' || typeof value === 'function')
    ? (Reflect.get(value, key) as unknown)
    : undefined;
}
export function nativeMethod(value: unknown, name: string): (...args: unknown[]) => unknown {
  const method = nativeProperty(value, name);
  if (typeof method !== 'function')
    throw new InspectorUnavailable('Native inspector method unavailable: ' + name + '.');
  return (...args) => Reflect.apply(method, value, args) as unknown;
}
function sourceLocation(value: unknown): InspectorSource | undefined {
  if (!value || typeof value !== 'object') return;
  const file = nativeProperty(value, 'file') ?? nativeProperty(value, 'fileName');
  const line = nativeProperty(value, 'line') ?? nativeProperty(value, 'lineNumber');
  const column = nativeProperty(value, 'column') ?? nativeProperty(value, 'columnNumber');
  if (
    typeof file !== 'string' ||
    file.length > 4096 ||
    typeof line !== 'number' ||
    !Number.isInteger(line) ||
    line < 1 ||
    typeof column !== 'number' ||
    !Number.isInteger(column) ||
    column < 1
  )
    return;
  return { file, line, column };
}
function inspectorSource(details: unknown): InspectorSource | undefined {
  const props = nativeProperty(details, 'props');
  const descriptor =
    props && typeof props === 'object'
      ? Object.getOwnPropertyDescriptor(props, '__bkbSource')
      : undefined;
  return (
    sourceLocation(
      descriptor && 'value' in descriptor ? (descriptor.value as unknown) : undefined,
    ) ?? sourceLocation(nativeProperty(details, 'source'))
  );
}
function inspectorProps(props: unknown) {
  const retained: Record<string, unknown> = {};
  if (props && typeof props === 'object') {
    for (const key of Object.keys(props).slice(0, 30)) {
      if (['children', '__bkbSource', '__proto__', 'constructor', 'prototype'].indexOf(key) !== -1)
        continue;
      const descriptor = Object.getOwnPropertyDescriptor(props, key);
      retained[key] =
        descriptor && 'value' in descriptor ? (descriptor.value as unknown) : '[accessor omitted]';
    }
  }
  const safe = serialize(retained);
  return JSON.stringify(safe).length > 8000 ? '[props exceed preview budget]' : safe;
}
export function summarizeInspectorSelection(
  selection: unknown,
  index?: number,
): InspectorSelection {
  const entries = nativeProperty(selection, 'hierarchy');
  if (!Array.isArray(entries) || !entries.length || entries.length > 40)
    throw new Error('Inspector hierarchy unavailable or exceeds 40 entries.');
  const selectedIndex = index === undefined ? nativeProperty(selection, 'selectedIndex') : index;
  if (typeof selectedIndex !== 'number' || !Number.isInteger(selectedIndex))
    throw new Error('Selected component index unavailable.');
  const selected = entries[selectedIndex] as unknown;
  if (!selected) throw new Error('Selected component unavailable.');
  const details =
    index === undefined ? selection : nativeMethod(selected, 'getInspectorData')(() => undefined);
  const source = inspectorSource(details);
  const frame = nativeProperty(selection, 'frame');
  const hierarchy = entries.map((entry: unknown) => {
    const information = nativeMethod(entry, 'getInspectorData')(() => undefined);
    const source = inspectorSource(information);
    const name = nativeProperty(entry, 'name');
    return {
      name: typeof name === 'string' ? name.slice(0, 128) : 'Unknown component',
      ...(source ? { source } : {}),
    };
  });
  return {
    hierarchy,
    selectedIndex,
    props: inspectorProps(nativeProperty(details, 'props')),
    ...(source ? { source } : {}),
    frame: {
      left: Number(nativeProperty(frame, 'left')),
      top: Number(nativeProperty(frame, 'top')),
      width: Number(nativeProperty(frame, 'width')),
      height: Number(nativeProperty(frame, 'height')),
    },
  };
}
