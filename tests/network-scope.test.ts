import { expect, it } from 'vitest';
import { networkRows, NETWORK_CHANNEL, matchesEventScope } from '../packages/protocol/src';
import type { LogEvent, Target } from '../packages/protocol/src';
import { EventBuffer } from '../packages/agent/src/event-buffer';
const target: Target = {
  id: 'target',
  projectId: 'project',
  workspaceId: 'workspace',
  runtimeInstanceId: 'runtime',
  appId: 'app',
  name: 'App',
  source: 'sdk',
  status: 'connected',
};
function event(index: number, extra: Partial<LogEvent> = {}): LogEvent {
  return {
    eventId: String(index),
    sequence: index,
    timestamp: index,
    channel: NETWORK_CHANNEL,
    name: 'event',
    kind: 'log',
    level: 'info',
    tags: {},
    source: 'sdk',
    projectId: target.projectId,
    workspaceId: target.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    payload: {
      version: 1,
      requestId: String(index),
      transport: 'fetch',
      method: 'GET',
      url: 'http://host/' + index,
      timestamp: index,
      phase: 'start',
    },
    ...extra,
  };
}
it('isolates workspace/runtime ownership, deduplicates terminal events and bounds visible network history', () => {
  const events = Array.from({ length: 205 }, (_, index) => event(index));
  events.push(
    event(999, { workspaceId: 'other' }),
    event(999, { runtimeInstanceId: 'old' }),
    event(999, { source: 'native' }),
  );
  const result = networkRows(events, target);
  expect(result.rows).toHaveLength(200);
  expect(result.rows[0]?.id).toBe('204');
  expect(result.rows.some((row) => row.id === '999')).toBe(false);
  expect(networkRows([event(1)], { ...target, status: 'disconnected' }).rows[0]?.status).toBe(
    'Disconnected',
  );
});
it('clears Network independently from Console and Native Logs', () => {
  const scope = {
    workspaceId: target.workspaceId,
    targetId: target.id,
    deviceId: 'all',
    metroEndpoint: 'all',
    layer: 'console' as const,
  };
  expect(matchesEventScope(event(1), scope)).toBe(false);
  expect(matchesEventScope(event(1), { ...scope, channel: NETWORK_CHANNEL })).toBe(true);
  expect(
    matchesEventScope(event(1, { channel: 'custom' }), { ...scope, channel: NETWORK_CHANNEL }),
  ).toBe(false);
});
it('retains collector coverage when clearing request history', () => {
  const buffer = new EventBuffer();
  buffer.add(event(0, { name: 'coverage' }));
  buffer.add(event(1));
  buffer.clear({
    workspaceId: target.workspaceId,
    targetId: target.id,
    deviceId: 'all',
    metroEndpoint: 'all',
    layer: 'console',
    channel: NETWORK_CHANNEL,
  });
  expect(buffer.snapshot().events.map((event) => event.name)).toEqual(['coverage']);
});
