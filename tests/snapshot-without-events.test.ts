import { expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import type { Target } from '../packages/protocol/src/index';
import { fixtureProject } from './project-harness';

const target: Target = {
  id: 'w:r',
  workspaceId: 'w',
  projectId: 'w:project',
  runtimeInstanceId: 'r',
  appId: 'com.example',
  name: 'Example',
  source: 'sdk',
  status: 'connected',
};

function storeWithOneEvent(): SessionStore {
  const store = new SessionStore();
  store.projects.set('w', { ...fixtureProject('w'), id: target.projectId });
  store.targets.set(target.id, target);
  store.addEvent({
    eventId: 'e1',
    sequence: 1,
    timestamp: 0,
    channel: 'console',
    name: 'app log',
    kind: 'log',
    level: 'info',
    payload: null,
    tags: {},
    projectId: target.projectId,
    workspaceId: 'w',
    targetId: target.id,
    runtimeInstanceId: 'r',
    source: 'sdk',
  });
  return store;
}

it('leaves the event buffer out of a snapshot that only checks bindings', () => {
  const store = storeWithOneEvent();
  expect(store.snapshot().events).toHaveLength(1);
  const light = store.snapshot({ withoutEvents: true });
  expect(light.events).toEqual([]);
  expect(light.eventRetention).toEqual([]);
  expect(light.targets.map((entry) => entry.id)).toEqual(['w:r']);
  expect(store.snapshot().events).toHaveLength(1);
});
