import { expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { captureLayer } from '../packages/protocol/src/capture-layer';
import { CAPTURE_LAYERS } from '../packages/protocol/src/capture-layers';
import { capturePausedSchema } from '../packages/protocol/src';
import type { LogEvent } from '../packages/protocol/src/models';
import { imageProject } from './images-harness';

const storeUpdate = {
  storeId: 'cart',
  store: 'cart',
  action: 'addItem',
  duringAsyncAction: false,
  changes: [],
  omittedChanges: 0,
  timestamp: 1,
  source: null,
};

function event(id: string, channel: string, payload: unknown): LogEvent {
  return {
    eventId: id,
    sequence: Number(id),
    timestamp: Number(id),
    channel,
    kind: 'log',
    name: 'update',
    level: 'info',
    tags: {},
    payload,
    projectId: 'workspace:project',
    workspaceId: 'workspace',
    targetId: 'workspace:target',
    runtimeInstanceId: 'runtime',
    source: 'sdk',
  } as LogEvent;
}

function store(): SessionStore {
  const session = new SessionStore();
  session.projects.set('workspace', {
    ...imageProject(),
    id: 'workspace:project',
    workspaceId: 'workspace',
  });
  session.targets.set('workspace:target', {
    id: 'workspace:target',
    workspaceId: 'workspace',
    projectId: 'workspace:project',
    runtimeInstanceId: 'runtime',
    appId: 'com.example',
    name: 'Example',
    source: 'sdk',
    status: 'connected',
  });
  return session;
}

const ids = (session: SessionStore): string[] => session.snapshot().events.map((e) => e.eventId);

it('puts each plugin channel in its own layer and leaves the other channels where they were', () => {
  expect(captureLayer({ source: 'sdk', channel: 'bkb.state-stores' })).toBe('stateStores');
  expect(captureLayer({ source: 'sdk', channel: 'bkb.query-cache' })).toBe('queryCache');
  expect(captureLayer({ source: 'sdk', channel: 'bkb.network' })).toBe('network');
  expect(captureLayer({ source: 'sdk', channel: 'custom' })).toBe('console');
  expect(captureLayer({ source: 'sdk', channel: 'bkb.renders' })).toBeUndefined();
  expect(captureLayer({ source: 'native', channel: 'bkb.state-stores' })).toBeUndefined();
});

it('pauses one plugin and nothing else', () => {
  const session = store();
  const focus = { kind: 'focus', clientId: 'c', timestamp: 1 };
  session.setCapturePaused('workspace', 'stateStores', true);
  session.addEvent(event('1', 'bkb.state-stores', storeUpdate));
  session.addEvent(event('2', 'bkb.query-cache', focus));
  session.addEvent(event('3', 'custom', null));
  expect(ids(session)).toEqual(['2', '3']);
  expect(session.snapshot().capturePaused).toEqual([
    { workspaceId: 'workspace', layer: 'stateStores' },
  ]);
  session.setCapturePaused('workspace', 'stateStores', false);
  session.addEvent(event('4', 'bkb.state-stores', storeUpdate));
  expect(ids(session)).toEqual(['2', '3', '4']);
  expect(session.snapshot().capturePaused).toEqual([]);
});

it('forgets a project’s pauses, plugin layers included, when the project is removed', () => {
  const session = store();
  for (const layer of CAPTURE_LAYERS) session.setCapturePaused('workspace', layer, true);
  expect(session.snapshot().capturePaused).toHaveLength(CAPTURE_LAYERS.length);
  session.removeProject('workspace');
  expect(session.snapshot().capturePaused).toEqual([]);
});

it('accepts a pause request for a plugin layer and rejects an unknown layer', () => {
  expect(capturePausedSchema.safeParse({ workspaceId: 'w', layer: 'queryCache' }).success).toBe(
    true,
  );
  expect(capturePausedSchema.safeParse({ workspaceId: 'w', layer: 'renders' }).success).toBe(false);
});
