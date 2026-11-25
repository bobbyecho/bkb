import { useEffect, useRef } from 'react';

export const AUTOSAVE_MS = 500;

// Saves `value` half a second after it last changed, while `ready` (changed, valid). Leaving the
// page sends a change that is still waiting instead of dropping it.
export function useAutosave<T>(value: T, ready: boolean, save: (value: T) => Promise<void>): void {
  const latest = useRef(save);
  latest.current = save;
  const waiting = useRef<{ value: T } | undefined>(undefined);
  useEffect(() => {
    waiting.current = undefined;
    if (!ready) return;
    waiting.current = { value };
    const timer = setTimeout(() => {
      waiting.current = undefined;
      void latest.current(value);
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [value, ready]);
  useEffect(
    () => () => {
      if (waiting.current) void latest.current(waiting.current.value);
    },
    [],
  );
}
