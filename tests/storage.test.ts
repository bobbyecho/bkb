import { expect, it, vi } from 'vitest';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { storageHarness } from './storage-harness';
import { createStorageDiagnostics, createAsyncStorageProvider } from '../packages/sdk/src/storage';
import { storageActionSchema } from '../packages/protocol/src/storage-workbench';

it('reads bounded native-style pages and values, redacts before transport and never writes', async () => {
  const frames = vi.spyOn(WebSocket.prototype, 'send');
  const harness = await storageHarness();
  try {
    const listing = await harness.keys();
    expect(listing.keys).toHaveLength(69);
    const selected = listing.keys.filter(
      (key) => ['unicode', 'nested', 'large'].includes(key.label) || key.redacted,
    );
    const result = await harness.store.storage.request({
      operation: 'values',
      scope: harness.scope,
      requestId: harness.requestId(),
      listingId: listing.listingId,
      keyIds: selected.map((key) => key.id),
    });
    assert(result.data?.kind === 'values');
    expect(
      result.data.values.some(
        (value) => value.status === 'found' && value.preview.text === '日本語 🌿',
      ),
    ).toBe(true);
    expect(
      result.data.values.filter((value) => value.status === 'found' && value.preview.redacted),
    ).toHaveLength(2);
    expect(
      result.data.values.some((value) => value.status === 'found' && value.preview.truncated),
    ).toBe(true);
    const transmitted = frames.mock.calls
      .map(([frame]) => (typeof frame === 'string' ? frame : ''))
      .join('');
    expect(transmitted).not.toContain('hidden-token');
    expect(transmitted).not.toContain('hidden-nested');
    expect(harness.reads.flat()).not.toContain('auth.token');
    expect(
      storageActionSchema.safeParse({ operation: 'delete', scope: harness.scope }).success,
    ).toBe(false);
    const missing = listing.keys.find((key) => key.label === 'key-0');
    assert(missing);
    harness.values.delete('key-0');
    const deleted = await harness.store.storage.request({
      operation: 'values',
      scope: harness.scope,
      requestId: harness.requestId(),
      listingId: listing.listingId,
      keyIds: [missing.id],
    });
    expect(deleted.data).toMatchObject({
      kind: 'values',
      values: [{ keyId: missing.id, status: 'missing' }],
    });
  } finally {
    await harness.close();
    frames.mockRestore();
  }
});

it('rejects stale listings, cross-target reads, failures and disposed providers', async () => {
  const harness = await storageHarness();
  try {
    const old = await harness.keys();
    const key = old.keys[0];
    assert(key);
    await harness.keys();
    await expect(
      harness.store.storage.request({
        operation: 'values',
        scope: harness.scope,
        requestId: harness.requestId(),
        listingId: old.listingId,
        keyIds: [key.id],
      }),
    ).rejects.toThrow('stale');
    await expect(
      harness.store.storage.request({
        operation: 'keys',
        scope: { ...harness.scope, targetId: 'other-target' },
        requestId: harness.requestId(),
      }),
    ).rejects.toThrow('unavailable');
    harness.client.disposeProvider('async-storage', 'AsyncStorage');
    await expect.poll(async () => (await harness.state()).sessions[0]?.status).toBe('disconnected');
    await expect(harness.keys()).rejects.toThrow('unavailable');
  } finally {
    await harness.close();
  }
  const failed = await storageHarness({
    id: 'failed',
    namespace: 'test',
    listKeys: () => Promise.reject(new Error('private-provider-error')),
    readValues: () => Promise.resolve([]),
  });
  try {
    await expect(failed.keys()).rejects.toThrow('Storage provider could not complete this read.');
  } finally {
    await failed.close();
  }
});

it('cancels pending provider reads and discards late completion after workspace removal', async () => {
  let release: (() => void) | undefined;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const harness = await storageHarness({
    id: 'slow',
    namespace: 'test',
    listKeys: async () => {
      await waiting;
      return { keys: ['key'], truncated: false };
    },
    readValues: () => Promise.resolve([]),
  });
  try {
    const requestId = harness.requestId();
    const pending = harness.store.storage.request({
      operation: 'keys',
      scope: harness.scope,
      requestId,
    });
    const rejected = expect(pending).rejects.toThrow('cancelled');
    await harness.store.storage.request({ operation: 'cancel', scope: harness.scope, requestId });
    await rejected;
    const removed = harness.store.storage.request({
      operation: 'keys',
      scope: harness.scope,
      requestId: harness.requestId(),
    });
    const stopped = expect(removed).rejects.toThrow('Workspace removed');
    harness.store.removeProject(harness.project.workspaceId);
    await stopped;
    release?.();
    expect(harness.store.snapshot().events).toEqual([]);
  } finally {
    release?.();
    await harness.close();
  }
});

it('supports the modern read interface and discloses truncated whole-store enumeration', async () => {
  const provider = createAsyncStorageProvider({
    getAllKeys: () => Promise.resolve(Array.from({ length: 1005 }, (_, index) => 'key-' + index)),
    getMany: (keys) => Promise.resolve(Object.fromEntries(keys.map((key) => [key, 'value']))),
  });
  const page = await provider.listKeys({ limit: 50 });
  expect(page.keys).toHaveLength(50);
  expect(page.truncated).toBe(true);
  expect(await provider.readValues(['key-1'])).toEqual([
    { key: 'key-1', status: 'found', value: 'value' },
  ]);
  const connect = vi.fn();
  vi.stubGlobal('WebSocket', connect);
  try {
    const integrations = new Proxy([], {
      get() {
        throw new Error('Disabled provider was inspected.');
      },
    });
    const client = createStorageDiagnostics(
      { enabled: false, projectId: '', connection: { endpoint: '', token: '' }, app: { id: '' } },
      integrations,
    );
    expect(client.getConnectionState()).toBe('disabled');
    expect(connect).not.toHaveBeenCalled();
    client.disconnect();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('keeps bounded multi-value Unicode replies compatible with the shared SDK transport', async () => {
  const harness = await storageHarness();
  try {
    for (const key of ['key-0', 'key-1']) harness.values.set(key, '界'.repeat(4000));
    const listing = await harness.keys();
    const result = await harness.store.storage.request({
      operation: 'values',
      scope: harness.scope,
      requestId: harness.requestId(),
      listingId: listing.listingId,
      keyIds: listing.keys
        .filter((key) => ['key-0', 'key-1'].includes(key.label))
        .map((key) => key.id),
    });
    assert(result.data?.kind === 'values');
    expect(result.data.values).toHaveLength(2);
    expect(
      result.data.values.every(
        (value) => value.status === 'found' && value.preview.text === '界'.repeat(4000),
      ),
    ).toBe(true);
  } finally {
    await harness.close();
  }
});
