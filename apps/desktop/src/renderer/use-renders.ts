import { useEffect, useRef, useState } from 'react';
import type {
  AgentSnapshot,
  Target,
  RenderSession,
  RendersAction,
  RenderHighlightSettings,
} from '@bkb/protocol';
import { operationError } from './use-agent';
export function useRenders(
  target: Target | undefined,
  session: RenderSession | undefined,
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [highlight, setHighlight] = useState<RenderHighlightSettings>({
    mode: 'off',
    holdMs: 500,
    intensity: 1,
  });
  const active = useRef(true),
    baseline = useRef(session?.state.status === 'tracking' ? session.baselineId : null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (target && baseline.current)
        void window.bkb
          .renders({
            workspaceId: target.workspaceId,
            targetId: target.id,
            runtimeInstanceId: target.runtimeInstanceId,
            operation: 'stop',
            baselineId: baseline.current,
          })
          .catch(() => undefined);
    };
  }, [target?.id, target?.runtimeInstanceId, target?.workspaceId]);
  async function operate(operation: RendersAction['operation']): Promise<void> {
    if (!target || !session || busy) return;
    const scope = {
      workspaceId: target.workspaceId,
      targetId: target.id,
      runtimeInstanceId: target.runtimeInstanceId,
    };
    const nextBaseline =
      operation === 'start' || operation === 'reset' ? crypto.randomUUID() : undefined;
    if (nextBaseline) baseline.current = nextBaseline;
    setBusy(true);
    setError('');
    await run(async () => {
      try {
        let snapshot = await window.bkb.renders({
          ...scope,
          operation,
          ...(nextBaseline ? { baselineId: nextBaseline } : {}),
          ...(operation === 'highlight' ? { highlight } : {}),
        });
        if (!active.current) return null;
        if (nextBaseline)
          snapshot = await window.bkb.renders({ ...scope, operation: 'highlight', highlight });
        if (operation === 'stop') baseline.current = null;
        return active.current ? snapshot : null;
      } catch (failure) {
        if (active.current) setError(operationError(failure));
        return null;
      } finally {
        if (active.current) setBusy(false);
      }
    });
  }
  return { busy, error, highlight, setHighlight, operate };
}
