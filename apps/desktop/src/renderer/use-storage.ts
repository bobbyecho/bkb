import { useEffect, useMemo, useState } from 'react';
import type { StorageSession } from '@bkb/protocol/storage-workbench';
import type { StorageIdentity, StorageKey, StorageRead } from '@bkb/protocol/storage-provider';
import { operationError } from './use-agent';

export function useStorageSessions(workspaceId: string) {
  const [sessions, setSessions] = useState<StorageSession[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    if (!workspaceId) {
      setSessions([]);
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
  return { sessions, error };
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
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    let requestId = '';
    const refresh = async (): Promise<void> => {
      setLoading(true);
      setError('');
      setKeys([]);
      setListingId('');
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
        if (current) setLoading(false);
      }
    };
    void refresh();
    return () => {
      current = false;
      if (requestId)
        void window.bkb.storage({ operation: 'cancel', scope, requestId }).catch(() => undefined);
    };
  }, [scope, revision]);
  return {
    keys,
    listingId,
    loading,
    truncated,
    updatedAt,
    error,
    refresh: () => setRevision((previous) => previous + 1),
  };
}
export function useStorageValue(scope: StorageIdentity, listingId: string, keyId: string) {
  const [value, setValue] = useState<StorageRead>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    const requestId = crypto.randomUUID();
    setValue(undefined);
    setError('');
    void window.bkb
      .storage({ operation: 'values', scope, listingId, keyIds: [keyId], requestId })
      .then((result) => {
        if (current && result.data?.kind === 'values') setValue(result.data.values[0]);
      })
      .catch((error: unknown) => {
        if (current) setError(operationError(error));
      });
    return () => {
      current = false;
      void window.bkb.storage({ operation: 'cancel', scope, requestId }).catch(() => undefined);
    };
  }, [scope, listingId, keyId, revision]);
  return { value, error, refresh: () => setRevision((previous) => previous + 1) };
}
