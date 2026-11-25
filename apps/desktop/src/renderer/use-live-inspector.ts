import { useEffect, useRef, useState } from 'react';
import type { LiveHover, PreviewRequest } from '@bkb/protocol';
import { operationError } from './use-agent';

type Point = { x: number; y: number };

// A start cancelled by a close or a newer start is not a problem to show.
export const isCancelled = (failure: unknown): boolean =>
  failure instanceof Error && /AbortError|Inspection cancelled/.test(failure.message);

const STALE = /expired|ownership changed|reopen|Capture again/i;

// Live inspection over the streamed device. The session is prepared once when the screen
// appears (not per Interact/Inspect switch), so switching modes is instant. Hovers ask only
// the renderer hit test, latest-wins and at most one in flight; `open` jumps to the source.
export function useLiveInspector(request: PreviewRequest | undefined, available: boolean) {
  const [session, setSession] = useState<{ id: string }>();
  const [hover, setHover] = useState<LiveHover | null>(null);
  const [error, setError] = useState('');
  const [epoch, setEpoch] = useState(0);
  const preparing = useRef(false);
  // The request object is rebuilt on every snapshot; only the binding it names matters.
  const requestKey = request
    ? `${request.targetId}:${request.runtimeInstanceId}:${request.bindingId}`
    : '';
  useEffect(() => {
    if (!available || !request) return;
    let active = true;
    preparing.current = true;
    setError('');
    window.bkb
      .startLiveInspection(request)
      .then((started) => {
        if (active) setSession({ id: started.id });
      })
      .catch((failure: unknown) => {
        if (active && !isCancelled(failure)) setError(operationError(failure));
      })
      .finally(() => {
        if (active) preparing.current = false;
      });
    return () => {
      active = false;
      setSession(undefined);
      setHover(null);
      void window.bkb.closeInspection().catch(() => undefined);
    };
  }, [available, requestKey, epoch]);
  const hoverAt = useHoverQueue(session, setHover, () => setEpoch((count) => count + 1));
  const open = async (point: Point): Promise<void> => {
    if (!session) return;
    setError('');
    try {
      await window.bkb.openInspectorAt({ id: session.id, ...point });
    } catch (failure) {
      const message = operationError(failure);
      // A stale session is rebuilt; the next click works.
      if (STALE.test(message)) setEpoch((count) => count + 1);
      else setError(message);
    }
  };
  return {
    ready: !!session,
    // The first preparation runs while the app may still be opening and can fail; switching to
    // Inspect or clicking the screen prepares again when there is no session.
    retry: (): void => {
      if (!session && !preparing.current) setEpoch((count) => count + 1);
    },
    hover,
    error,
    hoverAt,
    open,
    clearHover: () => setHover(null),
  };
}

// Hovers are latest-wins with at most one in flight. A hover the main process rejects because
// it holds a newer session (or none) asks once per session for a new one, instead of letting
// every later hover fail without a word.
function useHoverQueue(
  session: { id: string } | undefined,
  setHover: (hover: LiveHover | null) => void,
  renew: () => void,
): (point: Point) => void {
  const inFlight = useRef(false);
  const queued = useRef<Point | undefined>(undefined);
  const renewedFor = useRef<string | undefined>(undefined);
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
      .catch((failure: unknown) => {
        setHover(null);
        if (!STALE.test(operationError(failure)) || renewedFor.current === session.id) return;
        renewedFor.current = session.id;
        renew();
      })
      .finally(() => {
        inFlight.current = false;
        const next = queued.current;
        queued.current = undefined;
        if (next) hoverAt(next);
      });
  };
  return hoverAt;
}
