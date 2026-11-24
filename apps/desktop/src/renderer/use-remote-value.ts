import { useCallback, useEffect, useState } from 'react';
import type { JsonValue } from '@bkb/protocol';
import type { DataReply } from './plugin-requests';
import { operationError } from './use-agent';

export type RemoteValue =
  | { kind: 'loading' }
  | { kind: 'data'; value: JsonValue; truncated: boolean }
  | { kind: 'unavailable'; reason: string };

// A value held by the app, read when it is first needed, again when `refreshKey` changes or the
// app comes back, and on request. `load` must stay the same function while its inputs do.
export function useRemoteValue(
  load: () => Promise<DataReply>,
  connected: boolean,
  refreshKey: string,
): { state: RemoteValue; refresh: () => void } {
  const [state, setState] = useState<RemoteValue>({ kind: 'loading' });
  const refresh = useCallback((): void => {
    void load()
      .then((reply) =>
        setState(
          reply.outcome === 'data'
            ? { kind: 'data', value: reply.data, truncated: reply.truncated }
            : { kind: 'unavailable', reason: reply.outcome === 'refused' ? reply.reason : '' },
        ),
      )
      .catch((failure: unknown) =>
        setState({ kind: 'unavailable', reason: operationError(failure) }),
      );
  }, [load]);
  useEffect(() => {
    if (connected) refresh();
    else setState({ kind: 'unavailable', reason: 'The app is disconnected.' });
  }, [refreshKey, connected, refresh]);
  return { state, refresh };
}
