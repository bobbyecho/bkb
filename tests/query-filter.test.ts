import { describe, expect, it } from 'vitest';
import type { QueryEntry, TimelineEntry } from '../packages/protocol/src/query-cache-view';
import type { AgentSnapshot, Target } from '../packages/protocol/src/models';
import {
  matchesQuery,
  matchesTimeline,
  NO_FILTER,
  subjectWithClient,
} from '../apps/desktop/src/renderer/query-filter';
import { droppedMessage, pluginDrops } from '../apps/desktop/src/renderer/plugin-drops';

const entry = (clientId: string, key: string): QueryEntry =>
  ({ id: clientId + key, row: { clientId, key, status: 'success' } }) as unknown as QueryEntry;

describe('query filter', () => {
  it('keeps one client when asked, and every client otherwise', () => {
    const user = entry('queryClient', '["user","me"]');
    const admin = entry('adminClient', '["user","me"]');
    expect(matchesQuery(user, NO_FILTER) && matchesQuery(admin, NO_FILTER)).toBe(true);
    expect(matchesQuery(user, { ...NO_FILTER, client: 'adminClient' })).toBe(false);
    expect(matchesQuery(admin, { ...NO_FILTER, client: 'adminClient' })).toBe(true);
  });

  it('filters the timeline by client', () => {
    const fetched = {
      event: { kind: 'focus', clientId: 'adminClient', timestamp: 1 },
    } as unknown as TimelineEntry;
    expect(matchesTimeline(fetched, { ...NO_FILTER, client: 'queryClient' })).toBe(false);
    expect(matchesTimeline(fetched, { ...NO_FILTER, client: 'adminClient' })).toBe(true);
  });

  it('leads a subject with its client only when there are several', () => {
    expect(subjectWithClient('["a"]', 'admin', false)).toBe('["a"]');
    expect(subjectWithClient('["a"]', 'admin', true)).toBe('admin · ["a"]');
    expect(subjectWithClient('', 'admin', true)).toBe('admin');
  });
});

describe('plugin drops', () => {
  const target = { id: 'w:r', runtimeInstanceId: 'r1' } as Target;
  const snapshot = {
    clientDrops: [
      {
        workspaceId: 'w',
        targetId: 'w:r',
        runtimeInstanceId: 'r1',
        total: 9,
        plugins: { stateStores: 7 },
      },
    ],
  } as unknown as AgentSnapshot;

  it('counts drops of one capability for the selected runtime only', () => {
    expect(pluginDrops(snapshot, target, 'stateStores')).toBe(7);
    expect(pluginDrops(snapshot, target, 'queryCache')).toBe(0);
    expect(pluginDrops(snapshot, { ...target, runtimeInstanceId: 'r2' }, 'stateStores')).toBe(0);
    expect(pluginDrops(snapshot, undefined, 'stateStores')).toBe(0);
  });

  it('words the note for one and for many', () => {
    expect(droppedMessage(1, 'store updates')).toContain('1 store updates was dropped');
    expect(droppedMessage(5, 'store updates')).toContain('5 store updates were dropped');
  });
});
