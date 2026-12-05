import { expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import { fixtureProject } from './project-harness';

it('keeps one app runtime per project: the newest connection replaces the older one', async () => {
  const store = new SessionStore();
  const close = await startSdkServer(store);
  const project = fixtureProject('solo');
  store.projects.set(project.workspaceId, project);
  const connect = (name: string) =>
    createLogger({
      enabled: true,
      config: {
        projectId: project.id,
        token: project.token,
        connection: { endpoint: store.endpoint },
        app: { id: 'com.example', name },
      },
    });
  const live = () =>
    [...store.targets.values()].filter(
      (target) => target.workspaceId === project.workspaceId && target.status === 'connected',
    );
  const first = connect('first');
  first.log('first');
  try {
    await expect.poll(() => live().length).toBe(1);
    const firstId = live()[0]?.id;
    const second = connect('second');
    second.log('second');
    try {
      await expect.poll(() => live().map((target) => target.id)).not.toContain(firstId);
      expect(live()).toHaveLength(1);
      expect(store.targets.has(firstId ?? '')).toBe(false);
    } finally {
      second.disconnect();
    }
  } finally {
    first.disconnect();
    await close();
  }
});
