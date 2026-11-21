import { read, object } from './access';
export interface CommitHook {
  hook: object;
  renderers: Map<unknown, unknown>;
  roots: (id: unknown) => unknown[];
}
export function commitHook(target: object): CommitHook | undefined {
  let hook: unknown;
  // DevTools installs this known global as an accessor; app snapshots remain descriptor-only.
  try {
    hook = Reflect.get(target, '__REACT_DEVTOOLS_GLOBAL_HOOK__') as unknown;
  } catch {
    return;
  }
  const renderers = read(hook, 'renderers');
  const roots = read(hook, 'getFiberRoots');
  if (
    !object(hook) ||
    !(renderers instanceof Map) ||
    typeof read(hook, 'onCommitFiberRoot') !== 'function'
  )
    return;
  return {
    hook,
    renderers,
    roots: (id) => {
      if (typeof roots !== 'function') return [];
      const result: unknown = Reflect.apply(roots, hook, [id]);
      const values: unknown[] = [];
      if (result instanceof Set)
        result.forEach((value: unknown) => {
          if (values.length < 16) values.push(value);
        });
      return values;
    },
  };
}
export function observeHook(
  hook: object,
  key: string,
  receive: (args: unknown[]) => void,
): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(hook, key);
  const original = read(hook, key);
  const wrapper = function (this: unknown, ...args: unknown[]): unknown {
    try {
      return typeof original === 'function'
        ? (Reflect.apply(original, this, args) as unknown)
        : undefined;
    } finally {
      try {
        receive(args);
      } catch {
        /* Observation must not alter React's commit result. */
      }
    }
  };
  Object.defineProperty(hook, key, {
    configurable: descriptor?.configurable ?? true,
    enumerable: descriptor?.enumerable ?? true,
    writable: true,
    value: wrapper,
  });
  return () => {
    try {
      if (read(hook, key) !== wrapper) return;
      if (descriptor) Object.defineProperty(hook, key, descriptor);
      else Reflect.deleteProperty(hook, key);
    } catch {
      /* Preserve a later hook owner. */
    }
  };
}
