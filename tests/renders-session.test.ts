import { expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import { createRenderObserver, createRenderOverlay } from '../packages/sdk/src/renders';
import { fixtureProject } from './project-harness';
import { renderHarness } from './renders-harness';
it('routes observer controls and events through the paired SDK socket and rejects stale runtime scope', async () => {
  const store = new SessionStore(),
    project = fixtureProject(),
    test = renderHarness();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const observer = createRenderObserver({ enabled: true, target: test.target });
  const overlay = createRenderOverlay({ enabled: true, observer, measure: () => undefined });
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: store.endpoint },
      app: { id: 'renders', name: 'Render test' },
    },
    renders: observer,
  });
  try {
    logger.log('SDK alive');
    await expect.poll(() => store.renders.snapshot().length).toBe(1);
    const session = store.renders.snapshot()[0];
    if (!session) throw new Error('Missing observer session');
    const scope = {
      workspaceId: session.workspaceId,
      targetId: session.targetId,
      runtimeInstanceId: session.runtimeInstanceId,
    };
    await store.renders.action({ ...scope, operation: 'start', baselineId: 'first' });
    expect(store.renders.snapshot()[0]?.state.status).toBe('tracking');
    await store.renders.action({
      ...scope,
      operation: 'highlight',
      highlight: { mode: 'flash', holdMs: 500, intensity: 0.5 },
    });
    expect(store.renders.snapshot()[0]?.state.overlay).toMatchObject({
      mode: 'flash',
      effectiveMode: 'outline',
      reducedMotion: true,
    });
    test.root.current = {
      ...test.parent,
      alternate: test.parent,
      child: { ...test.child, alternate: test.child, memoizedProps: { value: 1 } },
    };
    test.hook.onCommitFiberRoot(1, test.root);
    await expect
      .poll(() => store.snapshot().events.filter((event) => event.channel === 'bkb.renders').length)
      .toBe(2);
    expect(
      store
        .snapshot()
        .events.every(
          (event) =>
            event.workspaceId === project.workspaceId &&
            event.runtimeInstanceId === session.runtimeInstanceId,
        ),
    ).toBe(true);
    await expect(
      store.renders.action({ ...scope, runtimeInstanceId: 'old', operation: 'stop' }),
    ).rejects.toThrow('current exact runtime');
    await store.renders.action({ ...scope, operation: 'reset', baselineId: 'second' });
    expect(store.renders.snapshot()[0]?.baselineId).toBe('second');
    await store.renders.action({ ...scope, operation: 'stop' });
    expect(store.renders.snapshot()[0]?.state.status).toBe('idle');
    expect(test.hook.onCommitFiberRoot).toBe(test.commit);
  } finally {
    logger.disconnect();
    observer.dispose();
    overlay.dispose();
    await close();
  }
});
