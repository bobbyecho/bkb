export type Callable = (...args: unknown[]) => unknown;
export function callable(value: unknown): value is Callable {
  return typeof value === 'function';
}
export function patch(target: object, key: string, value: Callable): () => void {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, {
    configurable: original?.configurable ?? true,
    enumerable: original?.enumerable ?? true,
    writable: original && 'writable' in original ? original.writable : true,
    value,
  });
  return () => {
    try {
      if (Reflect.get(target, key) !== value) return;
      if (original) Object.defineProperty(target, key, original);
      else Reflect.deleteProperty(target, key);
    } catch {
      /* A later owner may freeze its hook. */
    }
  };
}
