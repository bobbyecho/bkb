import { expect, it } from 'vitest';
import { MetroConnections } from '../packages/agent/src/metro';
import { SessionStore } from '../packages/agent/src/store';
import { metroHarness, workspace } from './metro-harness';

it('keeps workspaces with the same logical project and runtime page separate', async () => {
  const first = await metroHarness('first console');
  const second = await metroHarness('second console');
  const store = new SessionStore();
  const left = workspace('left-worktree');
  const right = workspace('right-worktree');
  store.projects.set(left.workspaceId, left);
  store.projects.set(right.workspaceId, right);
  const connections = new MetroConnections(store);
  try {
    await Promise.all([
      connections.connect(left, first.endpoint),
      connections.connect(right, second.endpoint),
    ]);
    await expect.poll(() => store.snapshot().events.length).toBe(2);
    expect(
      store
        .snapshot()
        .events.map((event) => [event.name, event.workspaceId])
        .sort(),
    ).toEqual([
      ['first console', left.workspaceId],
      ['second console', right.workspaceId],
    ]);
    expect(first.origins).toEqual([first.endpoint]);
    expect(second.origins).toEqual([second.endpoint]);
    await expect(
      connections.connect(right, first.endpoint.replace('127.0.0.1', 'localhost')),
    ).rejects.toThrow('another workspace');
    store.removeProject(left.workspaceId);
    await first.sendLog('late event after removal');
    await second.sendLog('still connected');
    expect(store.snapshot().events.map((event) => event.name)).toEqual([
      'second console',
      'still connected',
    ]);
  } finally {
    connections.close();
    await first.close();
    await second.close();
  }
});

it('reconnects one Metro without disturbing another and replaces runtime generations', async () => {
  const first = await metroHarness('first bundler');
  const second = await metroHarness('second bundler');
  const store = new SessionStore();
  const project = workspace('application');
  store.projects.set(project.workspaceId, project);
  const connections = new MetroConnections(store);
  try {
    await Promise.all([
      connections.connect(project, first.endpoint),
      connections.connect(project, second.endpoint),
    ]);
    await expect.poll(() => store.snapshot().events.length).toBe(2);
    const original = store.snapshot().events.find((event) => event.name === 'first bundler');
    await connections.connect(project, first.endpoint);
    await expect.poll(() => store.snapshot().events.length).toBe(3);
    const latest = store
      .snapshot()
      .events.filter((event) => event.name === 'first bundler')
      .at(-1);
    expect(latest?.targetId).toBe(original?.targetId);
    expect(latest?.runtimeInstanceId).not.toBe(original?.runtimeInstanceId);
    await first.resetRuntime();
    await first.sendLog('after context reset');
    const reset = store.snapshot().events.at(-1);
    expect(reset?.runtimeInstanceId).not.toBe(latest?.runtimeInstanceId);
    connections.closeEndpoint(project.workspaceId, first.endpoint);
    await second.sendLog('second remains attached');
    expect(store.snapshot().events.at(-1)?.name).toBe('second remains attached');
    expect(
      [...store.targets.values()].filter((target) => target.status === 'connected'),
    ).toHaveLength(1);
  } finally {
    connections.close();
    await first.close();
    await second.close();
  }
});

it('cancels superseded discovery and never attaches a late response after workspace removal', async () => {
  const server = await metroHarness('delayed discovery', true);
  const store = new SessionStore();
  const project = workspace('delayed-workspace');
  store.projects.set(project.workspaceId, project);
  const connections = new MetroConnections(store);
  try {
    const initial = connections.connect(project, server.endpoint);
    await expect.poll(server.discoveryCount).toBe(1);
    const replacement = connections.connect(project, server.endpoint);
    await expect.poll(server.discoveryCount).toBe(2);
    server.release();
    await Promise.all([initial, replacement]);
    await expect.poll(() => server.origins.length).toBe(1);
    connections.closeWorkspace(project.workspaceId);
    const pending = connections.connect(project, server.endpoint);
    await expect.poll(server.discoveryCount).toBe(3);
    store.removeProject(project.workspaceId);
    server.release();
    await pending;
    expect(store.snapshot().targets).toHaveLength(0);
    expect(server.origins).toHaveLength(1);
  } finally {
    connections.close();
    await server.close();
  }
});
