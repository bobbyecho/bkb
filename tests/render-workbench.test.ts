import { expect, it } from 'vitest';
import { renderEventSchema } from '../packages/protocol/src/diagnostics/renders';
import { logEventSchema, renderRows, matchesEventScope } from '../packages/protocol/src';
import { resolveRenderSource } from '../apps/desktop/src/main/render-source';
import { SessionStore } from '../packages/agent/src/store';
import { fixtureProject, fixtureTarget } from './project-harness';
const target = fixtureTarget();
function event(instanceId: string, count: number, overrides: Record<string, unknown> = {}) {
  return logEventSchema.parse({
    eventId: instanceId + count,
    sequence: count,
    timestamp: count,
    source: 'sdk',
    projectId: 'same-project',
    workspaceId: target.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    channel: 'bkb.renders',
    name: 'commit',
    kind: 'log',
    level: 'info',
    tags: {},
    payload: {
      kind: 'renders.committed',
      baselineId: 'baseline',
      instanceId,
      displayName: 'SameName',
      phase: count ? 'update' : 'mount',
      renderCount: count,
      mountCount: count ? 0 : 1,
      causes: [{ kind: 'unknown', reason: 'Opaque value' }],
      changes: [],
      truncated: false,
      source: { file: 'App.tsx', line: 1, column: 1, basis: 'babel-metadata' },
    },
    ...overrides,
  });
}
it('ranks distinct same-name instances by cumulative counts, separates mounts and filters exact scope and baseline', () => {
  const events = [
    event('first', 0),
    event('first', 4),
    event('second', 8),
    event('first', 5),
    event('foreign', 100, { runtimeInstanceId: 'other' }),
    event('foreign', 200, { workspaceId: 'other' }),
    event('foreign', 300, {
      payload: { ...renderEventSchema.parse(event('x', 1).payload), baselineId: 'old' },
    }),
  ];
  const rows = renderRows(events, target, 'baseline');
  expect(rows.map((row) => [row.id, row.latest.renderCount, row.latest.mountCount])).toEqual([
    ['second', 8, 0],
    ['first', 5, 0],
  ]);
  expect(rows[1]?.history).toHaveLength(3);
  expect(renderRows(events, target, 'next')).toEqual([]);
  expect(
    matchesEventScope(events[0] ?? event('fallback', 0), {
      workspaceId: target.workspaceId,
      targetId: 'all',
      deviceId: 'all',
      metroEndpoint: 'all',
      layer: 'console',
    }),
  ).toBe(false);
});
it('caps retained commits and instances without summing cumulative counts or reviving an unmounted instance', () => {
  const events = Array.from({ length: 25 }, (_, index) => event('first', index));
  events.push(
    event('unmount', 26, {
      payload: { kind: 'renders.unmounted', baselineId: 'baseline', instanceId: 'first' },
    }),
  );
  const row = renderRows(events, target, 'baseline')[0];
  expect(row?.history).toHaveLength(20);
  expect(row?.latest.renderCount).toBe(24);
  expect(row?.unmounted).toBe(true);
  expect(
    renderRows(
      Array.from({ length: 520 }, (_, index) => event('row' + index, 1)),
      target,
      'baseline',
    ),
  ).toHaveLength(512);
});
it('resolves sources from retained authenticated events and rejects stale runtime, baseline and instance selections', () => {
  const store = new SessionStore(),
    project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  store.targets.set(target.id, target);
  store.renders.register(target, project, 'observer', () => undefined);
  const snapshot = store.snapshot(),
    log = event('component', 1);
  snapshot.events = [log];
  const session = snapshot.renders?.[0];
  if (!session) throw new Error('Missing session');
  session.baselineId = 'baseline';
  const selection = {
    workspaceId: target.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    baselineId: 'baseline',
    instanceId: 'component',
    eventId: log.eventId,
  };
  expect(resolveRenderSource(snapshot, selection).source).toEqual({
    file: 'App.tsx',
    line: 1,
    column: 1,
  });
  for (const changed of [
    { runtimeInstanceId: 'old' },
    { baselineId: 'old' },
    { instanceId: 'other' },
    { workspaceId: 'other' },
    { eventId: 'cleared' },
  ])
    expect(() => resolveRenderSource(snapshot, { ...selection, ...changed })).toThrow(
      'no longer retained',
    );
});
