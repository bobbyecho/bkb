export function property(value: unknown, name: string): unknown {
  return value && (typeof value === 'object' || typeof value === 'function')
    ? (Reflect.get(value, name) as unknown)
    : undefined;
}
export function ownValue(value: unknown, name: string): unknown {
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) return;
  const descriptor = Object.getOwnPropertyDescriptor(value, name);
  return descriptor && 'value' in descriptor ? (descriptor.value as unknown) : undefined;
}
