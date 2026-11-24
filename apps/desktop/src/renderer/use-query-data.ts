import { useCallback, useEffect, useState } from 'react';
import type { JsonValue, QueryEntry, Target } from '@bkb/protocol';
import { sendQueryCommand } from './query-requests';
import { operationError } from './use-agent';

export type QueryDataState =
  | { kind: 'loading' }
  | { kind: 'data'; value: JsonValue; truncated: boolean }
  | { kind: 'unavailable'; reason: string };

// The data a query holds, read from the app when the query is selected, again when its data
// changes or the app comes back, and on request.
export function useQueryData(
  target: Target,
  entry: QueryEntry,
): { state: QueryDataState; refresh: () => void } {
  const [state, setState] = useState<QueryDataState>({ kind: 'loading' });
  const connected = target.status === 'connected';
  const { clientId, queryId } = entry.row;
  const refresh = useCallback((): void => {
    void sendQueryCommand(target, { operation: 'read-data', clientId, queryId })
      .then((result) =>
        setState(
          result.outcome === 'data'
            ? { kind: 'data', value: result.data, truncated: result.truncated }
            : { kind: 'unavailable', reason: result.outcome === 'refused' ? result.reason : '' },
        ),
      )
      .catch((failure: unknown) =>
        setState({ kind: 'unavailable', reason: operationError(failure) }),
      );
  }, [target, clientId, queryId]);
  useEffect(() => {
    if (connected) refresh();
    else setState({ kind: 'unavailable', reason: 'The app is disconnected.' });
  }, [entry.id, entry.row.updatedAt, connected, refresh]);
  return { state, refresh };
}
