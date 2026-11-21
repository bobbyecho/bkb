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
    const poll = async (): Promise<void> => {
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
        if (active)
          timer = setTimeout(() => {
            void poll();
          }, 1000);
      }
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  return { snapshot, error, run, report: setError };
}
