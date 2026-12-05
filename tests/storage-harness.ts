import { expect, vi } from 'vitest';
import { WebSocket } from 'ws';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createStorageDiagnostics, createAsyncStorageProvider } from '../packages/sdk/src/storage';
import { fixtureProject } from './project-harness';
import type {
  StorageKey,
  StorageIdentity,
  ReadOnlyStorageProvider,
} from '../packages/protocol/src/storage-provider';

export async function storageHarness(custom?: ReadOnlyStorageProvider) {
  vi.stubGlobal('WebSocket', WebSocket);
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const values = new Map(
    Array.from({ length: 65 }, (_, index) => ['key-' + index, 'value-' + index]),
  );
  values.set('unicode', '日本語 🌿');
  values.set('nested', '{"password":"hidden-nested","safe":1}');
  values.set('auth.token', 'hidden-token');
  values.set('large', 'x'.repeat(9000));
  const reads: string[][] = [];
  const provider =
    custom ??
    createAsyncStorageProvider({
      getAllKeys: () => Promise.resolve([...values.keys()]),
      multiGet: (keys) => {
        reads.push(keys);
        return Promise.resolve(keys.map((key) => [key, values.get(key) ?? null] as const));
      },
    });
  const closeServer = await startSdkServer(store);
  const client = createStorageDiagnostics(
    [{ provider, version: 'test', enumeration: 'native-all-keys' }],
    {
      enabled: true,
      config: {
        projectId: project.id,
        token: project.token,
        connection: { endpoint: store.endpoint },
        app: { id: 'storage-app' },
      },
    },
  );
  await expect.poll(() => client.getConnectionState()).toBe('connected');
  const state = () =>
    store.storage.request({ operation: 'state', workspaceId: project.workspaceId });
  const session = (await state()).sessions[0];
  if (!session) throw new Error('Storage provider not paired.');
  const scope = session.scope;
  let sequence = 0;
  const requestId = (): string => 'request-' + sequence++;
  return {
    store,
    project,
    values,
    reads,
    client,
    scope,
    state,
    requestId,
    keys: () => listStorageKeys(store, scope, requestId),
    close: async () => {
      client.disconnect();
      store.storage.close();
      await closeServer();
      vi.unstubAllGlobals();
    },
  };
}
async function listStorageKeys(
  store: SessionStore,
  scope: StorageIdentity,
  requestId: () => string,
) {
  const keys: StorageKey[] = [];
  let cursor: string | undefined;
  let listingId = '';
  do {
    const result = await store.storage.request({
      operation: 'keys',
      scope,
      requestId: requestId(),
      ...(cursor ? { cursor, listingId } : {}),
    });
    if (result.data?.kind !== 'keys') throw new Error('Missing storage key page.');
    keys.push(...result.data.keys);
    cursor = result.data.nextCursor;
    listingId = result.data.listingId;
  } while (cursor);
  return { keys, listingId };
}
