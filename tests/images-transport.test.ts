import { afterEach, expect, it, vi } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { ImageLoadObserver } from '../packages/sdk/src/images/observer';
import { imageClient, imageProject } from './images-harness';
import { createImageDiagnostics } from '../packages/sdk/src/images/client';

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
  vi.unstubAllGlobals();
});
async function connectImages() {
  const store = new SessionStore();
  const project = imageProject();
  store.projects.set(project.workspaceId, project);
  cleanup.push(await startSdkServer(store));
  const client = imageClient(store, project);
  cleanup.push(() => client.disconnect());
  expect(imageClient(store, project)).toBe(client);
  await expect.poll(() => store.images.snapshot().length).toBe(2);
  return { store, client };
}
it('captures both providers over authenticated WebSocket without mixing their lifecycle or fetching image bytes', async () => {
  const { store, client } = await connectImages();
  const observers = store.images.snapshot().map((session) => {
    store.images.action({
      targetId: session.scope.targetId,
      providerInstanceId: session.provider.providerInstanceId,
      action: 'start',
    });
    const observer = new ImageLoadObserver(
      client,
      session.provider.providerId,
      session.provider.providerId,
      0,
      { uri: 'https://host/image?token=secret' },
    );
    observer.mount();
    cleanup.push(() => observer.dispose());
    return observer;
  });
  await expect
    .poll(() => store.images.snapshot().every((session) => session.status === 'active'))
    .toBe(true);
  observers.forEach((observer) => observer.start());
  observers[0]?.succeed({ width: 10, height: 20 });
  observers[1]?.succeed({ width: 20, height: 30 }, 'memory');
  await expect
    .poll(() =>
      store.images.snapshot().every((session) => session.loads[0]?.outcome === 'succeeded'),
    )
    .toBe(true);
  expect(store.images.snapshot()[0]?.loads[0]).not.toHaveProperty('cache');
  expect(store.images.snapshot()[1]?.loads[0]?.cache).toBe('memory');
  const first = store.images.snapshot()[0];
  if (!first) throw new Error('Missing first provider');
  store.images.action({
    targetId: first.scope.targetId,
    providerInstanceId: first.provider.providerInstanceId,
    action: 'stop',
  });
  await expect.poll(() => first.status).toBe('idle');
  expect(client.active('expo-image')).toBe(true);
  observers[1]?.start();
  observers[1]?.fail();
  await expect.poll(() => store.images.snapshot()[1]?.loads.length).toBe(2);
  client.disconnect();
  await expect
    .poll(() => store.images.snapshot().every((session) => session.status === 'disconnected'))
    .toBe(true);
});
it('leaves production diagnostics disabled without accessing WebSocket or provider arguments', () => {
  vi.stubGlobal(
    'WebSocket',
    class {
      constructor() {
        throw new Error('Disabled diagnostics opened WebSocket');
      }
    },
  );
  const client = createImageDiagnostics(
    { enabled: false, projectId: '', connection: { endpoint: '', token: '' }, app: { id: '' } },
    new Proxy([], {
      get() {
        throw new Error('Disabled diagnostics inspected providers');
      },
    }),
  );
  expect(client.enabled).toBe(false);
  expect(client.active('react-native-image')).toBe(false);
  client.emit('react-native-image', {
    kind: 'images.started',
    instanceId: 'i',
    sourceRevision: 0,
    loadId: 'l',
    source: { status: 'redacted' },
  });
  expect(client.getDroppedEventCount()).toBe(0);
  client.disconnect();
});
it('keeps same-project worktrees and separate runtime generations isolated', async () => {
  const { store, client } = await connectImages();
  const secondProject = imageProject('second');
  store.projects.set(secondProject.workspaceId, secondProject);
  const second = imageClient(store, secondProject);
  cleanup.push(() => second.disconnect());
  await expect.poll(() => store.images.snapshot().length).toBe(4);
  const first = store.images.snapshot()[0];
  if (!first) throw new Error('Missing first provider');
  store.images.action({
    targetId: first.scope.targetId,
    providerInstanceId: first.provider.providerInstanceId,
    action: 'start',
  });
  await expect.poll(() => client.active('react-native-image')).toBe(true);
  expect(second.active('react-native-image')).toBe(false);
  const oldTarget = first.scope.targetId;
  client.disconnect();
  const replacement = imageClient(store, imageProject());
  cleanup.push(() => replacement.disconnect());
  await expect.poll(() => store.images.snapshot().length).toBe(6);
  expect(
    store.images
      .snapshot()
      .filter((session) => session.scope.targetId === oldTarget)
      .every((session) => session.status === 'disconnected'),
  ).toBe(true);
  expect(replacement.active('react-native-image')).toBe(false);
  store.removeProject('workspace');
  expect(store.images.snapshot().every((session) => session.scope.workspaceId === 'second')).toBe(
    true,
  );
});
