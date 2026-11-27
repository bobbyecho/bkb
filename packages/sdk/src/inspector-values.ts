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
// A plain data property, never an accessor, so reading metadata cannot run app code.
function ownValue(object: unknown, key: string): unknown {
  const descriptor =
    object && typeof object === 'object' ? Object.getOwnPropertyDescriptor(object, key) : undefined;
  return descriptor && 'value' in descriptor ? (descriptor.value as unknown) : undefined;
}
function inspectorSource(details: unknown): InspectorSource | undefined {
  return (
    sourceLocation(ownValue(nativeProperty(details, 'props'), '__bkbSource')) ??
    sourceLocation(nativeProperty(details, 'source'))
  );
}
const MAX_OWNER_STEPS = 64;
// Library UI (a modal, a sheet) has no source metadata of its own, because the Babel plugin
// skips dependencies. React Native's React 19 builds return the fiber of the nearest component
// as `closestInstance`; walking its owners reaches the nearest element written in the project,
// which is where the library component is used.
function nearestOwnerSource(selection: unknown): InspectorSource | undefined {
  let fiber = nativeProperty(selection, 'closestInstance');
  for (let step = 0; fiber && step < MAX_OWNER_STEPS; step++) {
    const source = sourceLocation(ownValue(nativeProperty(fiber, 'memoizedProps'), '__bkbSource'));
    if (source) return source;
    fiber = nativeProperty(fiber, '_debugOwner');
  }
  return undefined;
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
  // An explicit index asks for that entry itself; the owner chain belongs to the default one.
  const source =
    inspectorSource(details) ?? (index === undefined ? nearestOwnerSource(selection) : undefined);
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
