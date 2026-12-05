import { expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { EVENT_RETENTION as limits, eventIdentity } from '../packages/protocol/src/index';
import type { EventScope, LogEvent } from '../packages/protocol/src/index';
import { fixtureProject } from './project-harness';
function event(id: number, workspaceId = 'workspace'): LogEvent {
  return {
    eventId: String(id),
    sequence: id,
    timestamp: 0,
    channel: 'custom',
    name: 'operation',
    kind: 'log',
    level: 'info',
    payload: { authorization: 'secret', value: 'x'.repeat(20000) },
    tags: { token: 'private' },
    projectId: workspaceId + ':project',
    workspaceId,
    targetId: workspaceId + ':target',
    runtimeInstanceId: 'runtime',
    source: 'sdk',
  };
}
function store(clock?: () => number, workspaces = ['workspace']) {
  const store = new SessionStore(clock);
  for (const workspaceId of workspaces) {
    store.projects.set(workspaceId, {
      ...fixtureProject(),
      id: workspaceId + ':project',
      workspaceId,
    });
    store.targets.set(workspaceId + ':target', {
      id: workspaceId + ':target',
      workspaceId,
      projectId: workspaceId + ':project',
      runtimeInstanceId: 'runtime',
      appId: 'com.example',
      name: 'Example',
      source: 'sdk',
      status: 'connected',
    });
  }
  return store;
}
const scope: EventScope = {
  workspaceId: 'workspace',
  targetId: 'all',
  deviceId: 'all',
  metroEndpoint: 'all',
  layer: 'console',
};
it('deduplicates event identities and keeps nested values, text, names and tags as sent', () => {
  const session = store();
  const input = event(1);
  expect(eventIdentity({ ...input, targetId: 'a:b', eventId: 'c' })).not.toBe(
    eventIdentity({ ...input, targetId: 'a', eventId: 'b:c' }),
  );
  expect(eventIdentity(input)).not.toBe(
    eventIdentity({ ...input, runtimeInstanceId: 'replacement' }),
  );
  input.name = 'Authorization: Bearer private-name';
  input.tags = { api_key: 'private-tag', credential: 'private-tag', label: 'Bearer private-tag' };
  input.payload = {
    authorization: 'secret',
    nested: [{ passwd: 'hidden', value: 'Bearer hidden' }],
    url: 'https://user:pass@example.com/a',
  };
  session.addEvent(input);
  session.addEvent(input);
  const rows = session.snapshot().events;
  expect(rows).toHaveLength(1);
  expect(rows[0]?.name).toBe('Authorization: Bearer private-name');
  expect(rows[0]?.tags).toEqual(input.tags);
  expect(rows[0]?.payload).toMatchObject({
    authorization: 'secret',
    nested: [{ passwd: 'hidden', value: 'Bearer hidden' }],
    url: 'https://user:pass@example.com/a',
  });
});
it('evicts by workspace memory budget without losing another workspace history', () => {
  const session = store(undefined, ['workspace', 'other']);
  session.addEvent(event(0, 'other'));
  for (let index = 0; index < 1000; index++) session.addEvent(event(index));
  const snapshot = session.snapshot();
  expect(snapshot.events.filter((event) => event.workspaceId === 'workspace').length).toBeLessThan(
    limits.workspaceEvents,
  );
  expect(snapshot.events.some((event) => event.workspaceId === 'other')).toBe(true);
  expect(snapshot.droppedEvents).toBeGreaterThan(0);
  expect(snapshot.events.at(-1)?.eventId).toBe('999');
});
it('enforces global and workspace event counts and includes every retained event in snapshots', () => {
  const workspaces = ['workspace', 'b', 'c', 'd', 'e', 'f'];
  const session = store(undefined, workspaces);
  for (const workspace of workspaces)
    for (let index = 0; index <= limits.workspaceEvents; index++)
      session.addEvent({ ...event(index, workspace), payload: null });
  const snapshot = session.snapshot();
  expect(snapshot.events).toHaveLength(limits.maxEvents);
  expect(
    snapshot.eventRetention?.every((state) => state.retainedEvents <= limits.workspaceEvents),
  ).toBe(true);
  expect(snapshot.eventRetention?.reduce((sum, state) => sum + state.retainedEvents, 0)).toBe(
    snapshot.events.length,
  );
  expect(snapshot.droppedEvents).toBe(
    workspaces.length * (limits.workspaceEvents + 1) - limits.maxEvents,
  );
});
it('never removes events by age and keeps byte accounting exact', () => {
  let now = 0;
  const session = store(() => now);
  session.addEvent({ ...event(1), timestamp: -1 });
  now = limits.idleStreamMs * 10;
  session.addEvent({ ...event(2), timestamp: Number.MAX_SAFE_INTEGER });
  const snapshot = session.snapshot();
  expect(snapshot.events.map((event) => event.eventId)).toEqual(['1', '2']);
  expect(snapshot.eventRetention?.[0]).toMatchObject({ retainedEvents: 2, evictedEvents: 0 });
  expect(snapshot.eventRetention?.[0]?.retainedBytes).toBe(
    snapshot.events.reduce((sum, entry) => sum + Buffer.byteLength(JSON.stringify(entry)), 0),
  );
});
it('clears only the selected layer/device/Metro and suppresses SDK replay after Clear', () => {
  const session = store();
  session.addEvent({ ...event(1), deviceId: 'device-a', metroEndpoint: 'http://localhost:8081' });
  session.addEvent({ ...event(2), deviceId: 'device-b', metroEndpoint: 'http://localhost:8082' });
  session.addEvent({ ...event(3), source: 'native', deviceId: 'device-a' });
  session.clearEvents({ ...scope, deviceId: 'device-a', metroEndpoint: 'http://localhost:8081' });
  session.addEvent(event(1));
  expect(session.snapshot().events.map((event) => event.eventId)).toEqual(['2', '3']);
  session.clearEvents(scope);
  expect(session.snapshot().events.map((event) => event.source)).toEqual(['native']);
  expect(session.snapshot().droppedEvents).toBe(0);
});
it('rejects invalid ownership and oversized events, purges removed workspaces, and starts empty', () => {
  const session = store();
  session.addEvent({ ...event(0), projectId: 'wrong-project' });
  session.addEvent({ ...event(1), runtimeInstanceId: 'stale-runtime' });
  session.addEvent({ ...event(2), payload: 'x'.repeat(limits.eventBytes) });
  expect(session.snapshot().events).toHaveLength(0);
  expect(session.snapshot().eventRetention?.[0]?.oversizedEvents).toBe(1);
  session.addEvent(event(3));
  session.removeProject('workspace');
  expect(session.snapshot().eventRetention).toEqual([]);
  expect(session.snapshot().events).toEqual([]);
  expect(new SessionStore().snapshot().events).toEqual([]);
});

it('enforces the shared byte limit across workspaces and keeps loss counts scoped', () => {
  const workspaces = ['workspace', 'b', 'c', 'd', 'e'];
  const session = store(undefined, workspaces);
  for (const workspace of workspaces)
    for (let index = 0; index < 200; index++) session.addEvent(event(index, workspace));
  const snapshot = session.snapshot();
  expect(
    snapshot.eventRetention?.reduce((bytes, state) => bytes + state.retainedBytes, 0),
  ).toBeLessThanOrEqual(limits.maxBytes);
  expect(snapshot.eventRetention?.reduce((count, state) => count + state.evictedEvents, 0)).toBe(
    snapshot.droppedEvents,
  );
  expect(snapshot.events.length).toBeLessThan(1000);
});

it('drops events of a paused layer only, and lists the paused layers in the snapshot', () => {
  const session = store();
  session.setCapturePaused('workspace', 'console', true);
  session.addEvent(event(1));
  session.addEvent({ ...event(2), channel: 'bkb.network', payload: null });
  session.addEvent({ ...event(3), source: 'native' });
  expect(session.snapshot().events.map((entry) => entry.eventId)).toEqual(['2', '3']);
  expect(session.snapshot().capturePaused).toEqual([
    { workspaceId: 'workspace', layer: 'console' },
  ]);
  session.setCapturePaused('workspace', 'console', false);
  session.addEvent(event(4));
  expect(session.snapshot().events.map((entry) => entry.eventId)).toEqual(['2', '3', '4']);
  expect(session.snapshot().capturePaused).toEqual([]);
  expect(session.snapshot().droppedEvents).toBe(0);
});
