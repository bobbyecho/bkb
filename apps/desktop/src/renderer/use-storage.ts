import { useEffect, useMemo, useRef, useState } from 'react';
import type { StorageSession } from '@bkb/protocol/storage-workbench';
import { STORAGE_READ_BATCH } from '@bkb/protocol/storage-provider';
import type { StorageIdentity, StorageKey, StorageRead } from '@bkb/protocol/storage-provider';
import { operationError } from './use-agent';

export function useStorageSessions(workspaceId: string) {
  const [sessions, setSessions] = useState<StorageSession[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    if (!workspaceId) {
      setSessions([]);
      setReady(true);
      return;
    }
    const refresh = async (): Promise<void> => {
      try {
        const result = await window.bkb.storage({ operation: 'state', workspaceId });
        if (current) {
          setSessions(result.sessions);
          setError('');
        }
      } catch (error) {
        if (current) setError(operationError(error));
      } finally {
        if (current) setReady(true);
      }
    };
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 1000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [workspaceId]);
  return { sessions, ready, error };
}
export function useStorageScope(session: StorageSession): StorageIdentity {
  const { workspaceId, targetId, runtimeInstanceId, providerInstanceId } = session.scope;
  return useMemo(
    () => ({ workspaceId, targetId, runtimeInstanceId, providerInstanceId }),
    [workspaceId, targetId, runtimeInstanceId, providerInstanceId],
  );
}
export function useStorageKeys(scope: StorageIdentity) {
  const [revision, setRevision] = useState(0);
  const [keys, setKeys] = useState<StorageKey[]>([]);
  const [listingId, setListingId] = useState('');
  const [loading, setLoading] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(0);
  // True once the first listing has finished, so an empty list is never shown while reading.
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    let requestId = '';
    const refresh = async (): Promise<void> => {
      setLoading(true);
      setError('');
      const retained: StorageKey[] = [];
      let cursor: string | undefined;
      let listing: string | undefined;
      const deadline = Date.now() + 15000;
      try {
        do {
          requestId = crypto.randomUUID();
          const result = await window.bkb.storage({
            operation: 'keys',
            scope,
            requestId,
            ...(cursor ? { cursor, listingId: listing } : {}),
          });
          if (!current) return;
          if (result.data?.kind !== 'keys') throw new Error('Storage returned no key page.');
          retained.push(...result.data.keys);
          cursor = result.data.nextCursor;
          listing = result.data.listingId;
          setKeys(retained.slice());
          setListingId(listing);
          setTruncated(result.data.truncated || !!cursor);
        } while (cursor && retained.length < 1000 && Date.now() < deadline);
        setUpdatedAt(Date.now());
      } catch (error) {
        if (current) setError(operationError(error));
      } finally {
        if (current) {
          setLoading(false);
          setReady(true);
        }
      }
    };
    void refresh();
    return () => {
      current = false;
      if (requestId)
        void window.bkb.storage({ operation: 'cancel', scope, requestId }).catch(() => undefined);
    };
  }, [scope, revision]);
  // The listing follows the app: it is read again every few seconds instead of on a button.
  const busy = useRef(false);
  busy.current = loading;
  useEffect(() => {
    const timer = setInterval(() => {
      if (!busy.current) setRevision((previous) => previous + 1);
    }, 5000);
    return () => clearInterval(timer);
  }, []);
  return {
    keys,
    listingId,
    loading,
    ready,
    truncated,
    updatedAt,
    error,
    refresh: () => setRevision((previous) => previous + 1),
  };
}
// Values of the rows on screen, read in provider-sized batches. Earlier values stay shown
// while a newer listing is read.
export function useStorageValues(
  scope: StorageIdentity,
  listingId: string,
  keyIds: string[],
): Map<string, StorageRead> {
  const [values, setValues] = useState(new Map<string, StorageRead>());
  const wanted = keyIds.join('\n');
  useEffect(() => {
    if (!listingId || !keyIds.length) return;
    let current = true;
    const requests: string[] = [];
    const read = async (): Promise<void> => {
      for (let index = 0; index < keyIds.length && current; index += STORAGE_READ_BATCH) {
        const requestId = crypto.randomUUID();
        requests.push(requestId);
        try {
          const result = await window.bkb.storage({
            operation: 'values',
            scope,
            listingId,
            keyIds: keyIds.slice(index, index + STORAGE_READ_BATCH),
            requestId,
          });
          const data = result.data;
          if (current && data?.kind === 'values')
            setValues(
              (previous) =>
                new Map([...previous, ...data.values.map((v) => [v.keyId, v] as const)]),
            );
        } catch {
          return;
        }
      }
    };
    void read();
    return () => {
      current = false;
      for (const requestId of requests)
        void window.bkb.storage({ operation: 'cancel', scope, requestId }).catch(() => undefined);
    };
  }, [scope, listingId, wanted]);
  return values;
}
