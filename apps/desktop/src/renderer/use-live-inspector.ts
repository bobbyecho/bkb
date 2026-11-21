import { useEffect, useRef, useState } from 'react';
import type { InspectorResult, LiveHover, PreviewRequest } from '@bkb/protocol';
import { operationError } from './use-agent';

type Point = { x: number; y: number };

// Live inspection over the streamed device: hovers ask only the renderer hit test,
// latest-wins and at most one in flight; clicks run the fully validated selection.
export function useLiveInspector(request: PreviewRequest, enabled: boolean) {
  const [session, setSession] = useState<{ id: string }>();
  const [hover, setHover] = useState<LiveHover | null>(null);
  const [selection, setSelection] = useState<InspectorResult>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const queued = useRef<Point | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setBusy(true);
    setError('');
    window.bkb
      .startLiveInspection(request)
      .then((started) => {
        if (active) setSession({ id: started.id });
      })
      .catch((failure: unknown) => {
        if (active) setError(operationError(failure));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
      setSession(undefined);
      setHover(null);
      void window.bkb.closeInspection().catch(() => undefined);
    };
  }, [enabled, request]);
  const hoverAt = (point: Point): void => {
    if (!session) return;
    if (inFlight.current) {
      queued.current = point;
      return;
    }
    inFlight.current = true;
    void window.bkb
      .hoverInspection({ id: session.id, ...point })
      .then(setHover)
      .catch(() => setHover(null))
      .finally(() => {
        inFlight.current = false;
        const next = queued.current;
        queued.current = undefined;
        if (next) hoverAt(next);
      });
  };
  const select = async (point: Point, index?: number, open = false): Promise<void> => {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await window.bkb.inspectPoint({
        id: session.id,
        ...point,
        ...(index === undefined ? {} : { index }),
      });
      setSelection(result);
      if (open && result.navigation.status === 'available')
        await window.bkb.openInspectorSource(result.navigation.id);
    } catch (failure) {
      setError(operationError(failure));
    } finally {
      setBusy(false);
    }
  };
  return { ready: !!session, hover, selection, error, busy, hoverAt, select };
}
