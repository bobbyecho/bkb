import { expect, it } from 'vitest';
import {
  PresentationStore,
  PRESENTATION_KEY,
} from '../apps/desktop/src/renderer/presentation-store';
import { defaultPresentation } from '../apps/desktop/src/renderer/presentation-schema';
function storage(value: string | null = null) {
  const entries = new Map<string, string>(value === null ? [] : [[PRESENTATION_KEY, value]]);
  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
}
it('restores only validated selector/filter preferences without runtime state or diagnostics', () => {
  const disk = storage();
  const store = new PresentationStore(disk);
  store.update((previous) => ({
    ...previous,
    workspaceId: 'left',
    contexts: [
      { workspaceId: 'left', deviceId: 'device', targetId: 'runtime', metroEndpoint: 'all' },
    ],
    logs: [
      {
        scope: {
          workspaceId: 'left',
          deviceId: 'all',
          targetId: 'runtime',
          metroEndpoint: 'all',
          layer: 'console',
        },
        filters: { query: 'redux', level: 'warn', sourceKind: 'sdk', channel: 'redux' },
      },
    ],
  }));
  expect(new PresentationStore(disk).snapshot()).toEqual(store.snapshot());
  store.update((previous) => ({
    ...previous,
    events: [{ payload: 'private-history' }],
    token: 'secret',
  }));
  expect(store.snapshot().error).toContain('invalid');
  expect(disk.getItem(PRESENTATION_KEY)).not.toMatch(
    /private-history|secret|selectedId|paused|binding/,
  );
});
it('reports corrupt, unsupported and oversized saved preferences without overwriting them', () => {
  for (const value of [
    '{',
    JSON.stringify({ ...defaultPresentation(), version: 2 }),
    'x'.repeat(65537),
  ]) {
    const disk = storage(value);
    const store = new PresentationStore(disk);
    expect(store.snapshot().preferences).toEqual(defaultPresentation());
    expect(store.snapshot().error).toContain('Could not restore');
    expect(disk.getItem(PRESENTATION_KEY)).toBe(value);
  }
});
it('keeps choices in session and reports read/write failures without failing startup', () => {
  const store = new PresentationStore({
    getItem: () => {
      throw new Error('Unavailable storage');
    },
    setItem: () => {
      throw new Error('Quota exceeded');
    },
  });
  expect(store.snapshot().error).toContain('Could not restore');
  store.update((previous) => ({ ...previous, workspaceId: 'left' }));
  expect(store.snapshot().preferences.workspaceId).toBe('left');
  expect(store.snapshot().error).toContain('only to this session');
});
it('bounds encoded settings by discarding oldest contexts while preserving the newest choice', () => {
  const disk = storage();
  const store = new PresentationStore(disk);
  store.update((previous) => ({
    ...previous,
    workspaceId: 'workspace-31',
    contexts: Array.from({ length: 32 }, (_, index) => ({
      workspaceId: 'workspace-' + index,
      deviceId: 'd'.repeat(256),
      targetId: 't'.repeat(256),
      metroEndpoint: 'm'.repeat(2048),
    })),
  }));
  expect(disk.getItem(PRESENTATION_KEY)?.length).toBeLessThanOrEqual(65536);
  expect(store.snapshot().preferences.contexts.length).toBeLessThan(32);
  expect(store.snapshot().preferences.contexts.at(-1)?.workspaceId).toBe('workspace-31');
  store.update((previous) => ({
    ...previous,
    logs: [
      {
        scope: {
          workspaceId: 'workspace-31',
          targetId: 'all',
          deviceId: 'all',
          metroEndpoint: 'all',
          layer: 'console',
        },
        filters: { query: 'q'.repeat(512), level: 'all', sourceKind: 'all', channel: 'all' },
      },
    ],
  }));
  const restored = new PresentationStore(disk).snapshot().preferences;
  expect(restored.logs[0]?.filters.query).toHaveLength(512);
  expect(restored.contexts.some((entry) => entry.workspaceId === restored.workspaceId)).toBe(true);
});
