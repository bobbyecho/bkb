import { expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import { createRenderObserver } from '../packages/sdk/src/renders';
import { fixtureProject } from './project-harness';
import { renderHarness } from './renders-harness';
it('serializes real SDK target handover and late stop without affecting a replacement baseline', async () => {
  const store = new SessionStore();
  const close = await startSdkServer(store);
  const clients = ['left', 'right'].map((name) => {
    const project = fixtureProject(name);
    store.projects.set(project.workspaceId, project);
    const observer = createRenderObserver({ enabled: true, target: renderHarness().target });
    const logger = createLogger({
      enabled: true,
      config: {
        projectId: project.id,
        token: project.token,
        connection: { endpoint: store.endpoint },
        app: { id: name, name },
      },
      renders: observer,
    });
    logger.log('Ready');
    return { observer, logger };
  });
  try {
    await expect.poll(() => store.renders.snapshot().length).toBe(2);
    const left = store.renders.snapshot().find((session) => session.workspaceId === 'left'),
      right = store.renders.snapshot().find((session) => session.workspaceId === 'right');
    if (!left || !right) throw new Error('Missing sessions');
    await store.renders.action({ ...left, operation: 'start', baselineId: 'left-first' });
    const rightStart = store.renders.action({
      ...right,
      operation: 'start',
      baselineId: 'right-first',
    });
    const rightStop = store.renders.action({
      ...right,
      operation: 'stop',
      baselineId: 'right-first',
    });
    await Promise.all([rightStart, rightStop]);
    expect(store.renders.snapshot().every((session) => session.state.status === 'idle')).toBe(true);
    await store.renders.action({ ...right, operation: 'start', baselineId: 'right-next' });
    await expect(
      store.renders.action({ ...right, operation: 'stop', baselineId: 'right-first' }),
    ).rejects.toThrow('baseline has been replaced');
    expect(
      store.renders.snapshot().find((session) => session.workspaceId === 'right')?.state.status,
    ).toBe('tracking');
    clients[1]?.logger.disconnect();
    await expect.poll(() => store.targets.get(right.targetId)?.status).toBe('disconnected');
    expect(
      store.renders.snapshot().find((session) => session.targetId === right.targetId)?.baselineId,
    ).toBe('right-next');
    store.removeProject('right');
    expect(store.renders.snapshot().some((session) => session.workspaceId === 'right')).toBe(false);
  } finally {
    for (const client of clients) {
      client.logger.disconnect();
      client.observer.dispose();
    }
    await close();
  }
});
