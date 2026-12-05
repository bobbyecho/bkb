import { expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { SessionStore } from '../packages/agent/src/store';
import { replaceOlderRuntimes } from '../packages/agent/src/sdk-server';
import { NETWORK_CHANNEL, STATE_STORES_CHANNEL } from '../packages/protocol/src/index';
import type { LogEvent, Target } from '../packages/protocol/src/index';
import { fixtureProject } from './project-harness';

function runtime(workspaceId: string, runtimeInstanceId: string, status = 'connected'): Target {
  return {
    id: workspaceId + ':' + runtimeInstanceId,
    workspaceId,
    projectId: workspaceId + ':project',
    runtimeInstanceId,
    appId: 'com.example',
    name: 'Example',
    source: 'sdk',
    status: status === 'connected' ? 'connected' : 'disconnected',
  };
}

let sequence = 0;
function event(target: Target, fields: Partial<LogEvent>): LogEvent {
  sequence++;
  return {
    eventId: 'e' + sequence,
    sequence,
    timestamp: 0,
    channel: 'custom',
    name: 'operation',
    kind: 'log',
    level: 'info',
    payload: null,
    tags: {},
    projectId: target.projectId,
    workspaceId: target.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    source: 'sdk',
    ...fields,
  };
}

function seed(store: SessionStore, target: Target): void {
  store.projects.set(target.workspaceId, {
    ...fixtureProject(target.workspaceId),
    id: target.projectId,
  });
  store.targets.set(target.id, target);
  store.addEvent(event(target, { channel: 'console', name: 'app log' }));
  store.addEvent(event(target, { source: 'runtime', channel: 'console', name: 'runtime log' }));
  store.addEvent(event(target, { source: 'metro', channel: 'metro', name: 'bundle failed' }));
  store.addEvent(event(target, { channel: NETWORK_CHANNEL, name: 'event' }));
  store.addEvent(event(target, { source: 'native', channel: 'ReactNative', name: 'native line' }));
  store.addEvent(
    event(target, {
      channel: STATE_STORES_CHANNEL,
      name: 'update',
      payload: {
        storeId: 's',
        store: 'cart',
        action: 'add',
        duringAsyncAction: false,
        changes: [],
        omittedChanges: 0,
        timestamp: 0,
        source: null,
      },
    }),
  );
  store.networkBodies.receive(target, {
    type: 'network-body',
    bodyId: 'b',
    index: 0,
    last: true,
    text: 'full body',
  });
}

const names = (store: SessionStore, workspaceId: string): string[] =>
  store
    .snapshot()
    .events.filter((entry) => entry.workspaceId === workspaceId)
    .map((entry) => entry.name);

it('clears the captured data of a workspace when a new app runtime replaces the older one', () => {
  const store = new SessionStore();
  const old = runtime('w1', 'old', 'disconnected');
  const other = runtime('w2', 'other');
  seed(store, old);
  seed(store, other);
  const before = names(store, 'w2');
  expect(names(store, 'w1')).toEqual(before);
  expect(before).toEqual(
    expect.arrayContaining([
      'app log',
      'runtime log',
      'bundle failed',
      'event',
      'native line',
      'update',
    ]),
  );
  const reloaded = runtime('w1', 'new');
  store.targets.set(reloaded.id, reloaded);
  replaceOlderRuntimes(store, new Map<string, WebSocket>(), reloaded);
  // Metro output goes too: nothing captured before the reload is kept.
  expect(names(store, 'w1')).toEqual([]);
  expect(store.targets.has(old.id)).toBe(false);
  expect(() =>
    store.networkBodies.read({ workspaceId: 'w1', targetId: old.id, bodyId: 'b', offset: 0 }),
  ).toThrow();
  expect(names(store, 'w2')).toEqual(before);
  expect(
    store.networkBodies.read({ workspaceId: 'w2', targetId: other.id, bodyId: 'b', offset: 0 })
      .text,
  ).toBe('full body');
});

it('keeps the data when the first app runtime of a workspace connects', () => {
  const store = new SessionStore();
  const first = runtime('w1', 'first');
  seed(store, first);
  const count = names(store, 'w1').length;
  replaceOlderRuntimes(store, new Map<string, WebSocket>(), first);
  expect(names(store, 'w1')).toHaveLength(count);
});
