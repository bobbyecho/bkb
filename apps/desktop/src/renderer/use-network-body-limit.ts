import { useEffect } from 'react';
import { DEFAULT_NETWORK_BODY_LIMIT_MB } from '@bkb/protocol';
import { usePresentation } from './use-presentation';

// How much memory the agent may use for full network bodies, a saved view preference.
export function useNetworkBodyLimit(): [number, (megabytes: number) => void] {
  const { preferences, update } = usePresentation();
  const megabytes = preferences.networkBodyLimitMb ?? DEFAULT_NETWORK_BODY_LIMIT_MB;
  return [megabytes, (next) => update((previous) => ({ ...previous, networkBodyLimitMb: next }))];
}

// Hands the saved limit to the agent at start and after every change. A failure keeps the
// agent's current limit (100 MB at start); the next change tries again.
export function useNetworkBodyLimitSync(): void {
  const [megabytes] = useNetworkBodyLimit();
  useEffect(() => {
    window.bkb.setNetworkBodyLimit(megabytes).catch(() => undefined);
  }, [megabytes]);
}
