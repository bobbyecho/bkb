import { expect, it } from 'vitest';
import { describeCacheEvent, queryCacheView } from '../packages/protocol/src/query-cache-view';
import type { LogEvent, Target } from '../packages/protocol/src/models';
import type { CacheEventPayload } from '../packages/protocol/src/diagnostics/query-cache';

const target = { id: 'w:r', workspaceId: 'w', runtimeInstanceId: 'r' } as Target;

const row = (queryId: string, key: string, status: string, patch: Record<string, unknown> = {}) =>
  ({
    kind: 'row',
    clientId: 'queryClient',
    timestamp: 1,
    row: {
      clientId: 'queryClient',
      queryId,
      key,
      status,
      observers: 1,
      fetchCount: 0,
      updatedAt: null,
      refetchable: true,
      source: null,
      ...patch,
    },
  }) as CacheEventPayload;

function event(id: string, payload: unknown, patch: Partial<LogEvent> = {}): LogEvent {
  return {
    eventId: id,
    sequence: 0,
    timestamp: Number(id.replace(/\D/g, '')) || 0,
    channel: 'bkb.query-cache',
    kind: 'log',
    name: 'update',
    level: 'info',
    payload,
    projectId: 'p',
    workspaceId: 'w',
    targetId: 'w:r',
    runtimeInstanceId: 'r',
    source: 'sdk',
    ...patch,
  } as LogEvent;
}

it('keeps the latest row of each query and drops a query that was removed', () => {
  const view = queryCacheView(
    [
      event('e1', row('a', "['a']", 'fetching')),
      event('e2', row('b', "['b']", 'fresh')),
      event('e3', row('a', "['a']", 'fresh')),
      event('e4', {
        kind: 'query',
        clientId: 'queryClient',
        timestamp: 4,
        queryId: 'b',
        key: "['b']",
        phase: 'removed',
        durationMs: null,
        error: null,
      }),
    ],
    target,
  );
  expect(view.queries.map((entry) => [entry.row.key, entry.row.status])).toEqual([
    ["['a']", 'fresh'],
  ]);
  expect(view.timeline.map((entry) => entry.event.kind)).toEqual(['query']);
  expect(view.clientIds).toEqual(['queryClient']);
});

it('keeps things that happened in order and skips other runtimes and invalid payloads', () => {
  const view = queryCacheView(
    [
      event('e1', { kind: 'focus', clientId: 'queryClient', timestamp: 1 }),
      event('e2', { kind: 'online', clientId: 'queryClient', timestamp: 2 }),
      event(
        'x',
        { kind: 'focus', clientId: 'queryClient', timestamp: 3 },
        { runtimeInstanceId: 'old' },
      ),
      event('y', { kind: 'nope' }),
      event('z', { kind: 'focus', clientId: 'queryClient', timestamp: 3 }, { channel: 'custom' }),
    ],
    target,
  );
  expect(view.timeline.map((entry) => entry.event.kind)).toEqual(['focus', 'online']);
});

it('treats the same key in two clients as two queries', () => {
  const second = row('a', "['a']", 'fresh', { clientId: 'other' });
  second.clientId = 'other';
  const view = queryCacheView(
    [event('e1', row('a', "['a']", 'fresh')), event('e2', second)],
    target,
  );
  expect(view.queries).toHaveLength(2);
  expect(view.clientIds).toEqual(['other', 'queryClient']);
});

it('describes each kind of event in words', () => {
  const base = { clientId: 'queryClient', timestamp: 1 };
  const describe = (payload: Record<string, unknown>) =>
    describeCacheEvent({ ...base, ...payload } as never);
  expect(
    describe({
      kind: 'query',
      queryId: 'q',
      key: "['a']",
      phase: 'succeeded',
      durationMs: 278.4,
      error: null,
    }),
  ).toEqual({ kind: 'Query', subject: "['a']", text: 'Succeeded · 278 ms' });
  expect(
    describe({
      kind: 'query',
      queryId: 'q',
      key: "['a']",
      phase: 'failed',
      durationMs: 12,
      error: 'boom',
    }).text,
  ).toBe('Failed · 12 ms · boom');
  expect(
    describe({
      kind: 'query',
      queryId: 'q',
      key: "['a']",
      phase: 'fetch-started',
      durationMs: null,
      error: null,
    }).text,
  ).toBe('Fetch started');
  expect(
    describe({
      kind: 'mutation',
      mutationId: 1,
      name: 'addTodo',
      phase: 'started',
      variables: {
        status: 'available',
        format: 'javascript-preview',
        text: '{"title":"Buy milk"}',
      },
      durationMs: null,
      error: null,
    }),
  ).toEqual({ kind: 'Mutation', subject: 'addTodo', text: 'Started · {"title":"Buy milk"}' });
  expect(
    describe({
      kind: 'mutation',
      mutationId: 1,
      name: 'addTodo',
      phase: 'failed',
      variables: null,
      durationMs: 281,
      error: 'nope',
    }).text,
  ).toBe('Failed · 281 ms · nope');
  expect(describe({ kind: 'focus' }).text).toBe('Window focused');
  expect(describe({ kind: 'online' })).toEqual({
    kind: 'Network',
    subject: '',
    text: 'Back online',
  });
  expect(describe({ kind: 'request', action: 'refetch', queryId: 'q', key: "['a']" }).text).toBe(
    'Refetch requested from BKB',
  );
  expect(describe({ kind: 'request', action: 'invalidate', queryId: 'q', key: "['a']" }).text).toBe(
    'Invalidated from BKB',
  );
});
