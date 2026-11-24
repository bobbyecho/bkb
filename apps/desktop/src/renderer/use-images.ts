import { useEffect, useRef, useState } from 'react';
import type { ImageSession } from '@bkb/protocol/images-workbench';

export function useImages(sessions: ImageSession[], targetId: string) {
  const [providerId, selectProvider] = useState('');
  // The chosen provider, else the first one: the developer is never asked to pick before seeing images.
  const session =
    sessions.find((entry) => entry.provider.providerInstanceId === providerId) ?? sessions[0];
  const [error, setError] = useState('');
  const initiated = useRef(new Map<string, ImageSession>());
  const mounted = useRef(true);
  const latest = useRef(sessions);
  latest.current = sessions;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const owned = new Map(initiated.current);
      for (const entry of latest.current)
        if (entry.status === 'active' || entry.status === 'starting')
          owned.set(entry.provider.providerInstanceId, entry);
      for (const entry of owned.values())
        void window.bkb
          .imageAction({
            targetId: entry.scope.targetId,
            providerInstanceId: entry.provider.providerInstanceId,
            action: 'stop',
          })
          .catch(() => undefined);
    };
  }, []);
  const operate = async (action: 'start' | 'stop' | 'clear'): Promise<void> => {
    if (!session) return;
    if (action === 'start') initiated.current.set(session.provider.providerInstanceId, session);
    try {
      await window.bkb.imageAction({
        targetId,
        providerInstanceId: session.provider.providerInstanceId,
        action,
      });
      if (mounted.current) setError('');
    } catch (failure) {
      if (mounted.current)
        setError(failure instanceof Error ? failure.message : 'Image capture failed.');
    }
  };
  // Capture runs while Images is open: it starts by itself, once per provider, and stops when
  // the view closes.
  const attempted = useRef(new Set<string>());
  const [paused, setPaused] = useState(false);
  const sessionId = session?.provider.providerInstanceId ?? '';
  useEffect(() => {
    if (paused || !sessionId || session?.status !== 'idle' || attempted.current.has(sessionId))
      return;
    attempted.current.add(sessionId);
    void operate('start');
  }, [paused, sessionId, session?.status]);
  const pause = {
    paused,
    toggle: () => {
      setPaused(!paused);
      void operate(paused ? 'start' : 'stop');
    },
  };
  return { session, providerId, selectProvider, error, operate, pause, report: setError };
}
