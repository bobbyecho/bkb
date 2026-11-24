// Labels the `set` calls of a store with the action that made them: the action functions kept
// in the state are replaced by wrappers that name themselves while they run.

export interface ActionContext {
  name: string;
  isAsync: boolean;
}

export interface ActionTracker {
  current: () => ActionContext | null;
  // The state keys to patch so every action (and every action one object level down, like
  // `actions.reset`) runs through the tracker.
  patchFor: (state: Record<string, unknown>) => Record<string, unknown>;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function createActionTracker(): ActionTracker {
  let active: ActionContext | null = null;

  function wrap(name: string, action: (...args: unknown[]) => unknown) {
    return function wrapped(this: unknown, ...args: unknown[]): unknown {
      const previous = active;
      active = { name, isAsync: false };
      let result: unknown;
      try {
        result = action.apply(this, args);
      } catch (error) {
        active = previous;
        throw error;
      }
      if (!isPromiseLike(result)) {
        active = previous;
        return result;
      }
      // Until the promise settles, updates are attributed to this action: after an `await`
      // the action is no longer on the call stack, so nothing else says where they come from.
      const pending: ActionContext = { name, isAsync: true };
      active = pending;
      const release = (): void => {
        if (active === pending) active = previous;
      };
      result.then(release, release);
      return result;
    };
  }

  function patchFor(state: Record<string, unknown>): Record<string, unknown> {
    const patch: Record<string, unknown> = {};
    for (const key of Object.keys(state)) {
      const value = state[key];
      if (typeof value === 'function') {
        patch[key] = wrap(key, value as (...args: unknown[]) => unknown);
      } else if (isPlainRecord(value)) {
        const nested: Record<string, unknown> = { ...value };
        let changed = false;
        for (const name of Object.keys(value)) {
          const inner = value[name];
          if (typeof inner !== 'function') continue;
          nested[name] = wrap(key + '.' + name, inner as (...args: unknown[]) => unknown);
          changed = true;
        }
        if (changed) patch[key] = nested;
      }
    }
    return patch;
  }

  return { current: () => active, patchFor };
}
