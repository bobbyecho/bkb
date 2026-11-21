export function read(value: unknown, key: string): unknown {
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) return;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && 'value' in descriptor ? (descriptor.value as unknown) : undefined;
  } catch {
    return;
  }
}
export function object(value: unknown): value is object {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}
export function entries(value: unknown): string[] {
  try {
    return object(value) ? Object.keys(value).slice(0, 21) : [];
  } catch {
    return [];
  }
}
