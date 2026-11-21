import { useEffect, useRef, useState } from 'react';
import type { ImageSession } from '@bkb/protocol/images-workbench';

export function useImages(sessions: ImageSession[], targetId: string) {
  const [providerId, selectProvider] = useState('');
  const session =
    sessions.find((entry) => entry.provider.providerInstanceId === providerId) ??
    (!providerId && sessions.length === 1 ? sessions[0] : undefined);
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
  return { session, providerId, selectProvider, error, operate, report: setError };
}
