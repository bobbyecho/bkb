import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

// Consumers are keyed by scope; only presentation state belongs in this session cache.
export function createViewState<T>(
  initial: () => T,
): (scope: string, fallback?: T) => [T, Dispatch<SetStateAction<T>>] {
  const entries = new Map<string, T>();
  return function useViewState(scope: string, fallback?: T) {
    const [value, setValue] = useState(() => entries.get(scope) ?? fallback ?? initial());
    const latest = useRef(value);
    latest.current = value;
    useEffect(
      () => () => {
        entries.delete(scope);
        entries.set(scope, latest.current);
        while (entries.size > 32) {
          const oldest = entries.keys().next().value;
          if (oldest === undefined) break;
          entries.delete(oldest);
        }
      },
      [scope],
    );
    return [value, setValue];
  };
}
