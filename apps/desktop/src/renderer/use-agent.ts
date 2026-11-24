import { useCallback, useEffect, useState } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';

export function operationError(failure: unknown): string {
  if (!(failure instanceof Error)) return 'Operation failed.';
  return failure.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
}

export function useAgent(): {
  snapshot: AgentSnapshot | undefined;
  error: string;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  report: (message: string) => void;
} {
  const [snapshot, setSnapshot] = useState<AgentSnapshot>();
  const [error, setError] = useState('');
  const run = useCallback(async (operation: () => Promise<AgentSnapshot | null>) => {
    try {
      const next = await operation();
      if (next) setSnapshot(next);
      setError('');
    } catch (failure) {
      setError(operationError(failure));
    }
  }, []);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let polling = false;
    let again = false;
    let nudge: ReturnType<typeof setTimeout> | undefined;
    const poll = async (): Promise<void> => {
      polling = true;
      try {
        const next = await window.bkb.snapshot();
        if (active) {
          setSnapshot(next);
        }
      } catch (failure) {
        if (active) {
          setSnapshot(undefined);
          setError(operationError(failure));
        }
      } finally {
        polling = false;
        if (active)
          timer = setTimeout(
            () => {
              void poll();
            },
            again ? 0 : 1000,
          );
        again = false;
      }
    };
    void poll();
    // New events ask for an early refresh; at most one per 100 ms keeps a log flood cheap.
    const stopEvents = window.bkb.onEvents(() => {
      if (nudge) return;
      nudge = setTimeout(() => {
        nudge = undefined;
        if (!active) return;
        if (polling) again = true;
        else {
          clearTimeout(timer);
          void poll();
        }
      }, 100);
    });
    return () => {
      active = false;
      stopEvents();
      clearTimeout(timer);
      clearTimeout(nudge);
    };
  }, []);
  return { snapshot, error, run, report: setError };
}
