import { WebSocket } from 'ws';
import { expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import { imageProject, imageTarget, rnImageProvider } from './images-harness';
import {
  identityRegistrySchema,
  sdkHelloSchema,
  runtimeCapabilityNames,
} from '../packages/protocol/src';
import type { Target, NativeBinding } from '../packages/protocol/src';
function setup() {
  const store = new SessionStore();
  const project = imageProject();
  const target: Target = imageTarget();
  store.projects.set(project.workspaceId, project);
  store.targets.set(target.id, target);
  return { store, project, target };
}
it('keeps worktrees and runtime generations distinct without inferring Metro or device links', () => {
  const { store, project, target } = setup();
  const other = imageProject('second-worktree');
  project.metroEndpoints = ['http://127.0.0.1:8081'];
  other.metroEndpoints = ['http://127.0.0.1:8082'];
  store.projects.set(other.workspaceId, other);
  store.targets.set('other', imageTarget(other.workspaceId));
  const before = store.snapshot().registry;
  expect(identityRegistrySchema.safeParse(before).success).toBe(true);
  expect(new Set(before?.runtimes.map((runtime) => runtime.runtimeId)).size).toBe(2);
  expect(before?.runtimes[0]?.metro.status).toBe('unbound');
  expect(before?.runtimes[0]?.native.status).toBe('unbound');
  expect(before?.runtimes[0]?.capabilityVersion).toBeNull();
  expect(before?.runtimes[0]?.metadata).toBeNull();
  const oldId = before?.runtimes[0]?.runtimeId;
  target.runtimeInstanceId = 'replacement';
  expect(store.snapshot().registry?.runtimes[0]?.runtimeId).not.toBe(oldId);
  expect(before?.runtimes[0]?.runtimeInstanceId).toBe('runtime');
  expect(JSON.stringify(before)).not.toContain(project.token);
});
it('requires a current native session, peer and connected device before publishing a process identity', () => {
  const { store, project, target } = setup();
  const binding: NativeBinding = {
    id: 'proof',
    deviceId: 'android:serial',
    platform: 'android',
    appId: target.appId,
    pid: 42,
    identity: 'boot:uid:birth',
    verifiedAt: 1,
  };
  target.binding = binding;
  target.deviceId = binding.deviceId;
  store.devices = [
    {
      id: binding.deviceId,
      name: 'Android',
      platform: 'android',
      kind: 'physical',
      status: 'connected',
    },
  ];
  expect(store.snapshot().registry?.runtimes[0]?.native.status).toBe('unbound');
  expect(store.snapshot().targets[0]?.binding).toBeUndefined();
  expect(store.snapshot().targets[0]?.deviceId).toBeUndefined();
  store.nativePeers.set(target.id, { target, project, send: () => undefined });
  store.nativeLogs = [
    {
      workspaceId: project.workspaceId,
      targetId: target.id,
      runtimeInstanceId: target.runtimeInstanceId,
      deviceId: binding.deviceId,
      status: 'idle',
      reason: 'Verified',
      binding,
      droppedLines: 0,
    },
  ];
  const verified = store.snapshot().registry;
  expect(identityRegistrySchema.safeParse(verified).success).toBe(true);
  expect(verified?.runtimes[0]?.native.status).toBe('verified');
  const previous = verified?.runtimes[0]?.native;
  binding.identity = 'boot:uid:new-birth';
  const replacement = store.snapshot().registry?.runtimes[0]?.native;
  if (previous?.status !== 'verified' || replacement?.status !== 'verified')
    throw new Error('No native identity');
  expect(replacement.processGenerationId).not.toBe(previous.processGenerationId);
  const device = store.devices[0];
  if (!device) throw new Error('No device');
  device.status = 'disconnected';
  expect(store.snapshot().registry?.runtimes[0]?.native.status).toBe('unbound');
  expect(store.snapshot().targets[0]?.capabilities?.nativeLogs).toMatchObject({
    status: 'unavailable',
    cause: 'unbound',
  });
});
it('derives provider capabilities from live registrations and makes disconnected reports unavailable', () => {
  const { store, target } = setup();
  store.images.register(target, [rnImageProvider], () => undefined);
  store.assetExplorer.register(target, 'registry');
  target.capabilities = {
    assetRegistration: { status: 'limited', reason: 'Registered runtime subset' },
  };
  expect(store.snapshot().targets[0]?.capabilities?.assetRegistration?.status).toBe('limited');
  store.storage.register(
    target,
    [
      {
        id: 'custom',
        namespace: 'settings',
        version: '1',
        instanceId: 'provider',
        enumeration: 'native-all-keys',
      },
    ],
    () => undefined,
  );
  const ready = store.snapshot();
  expect(ready.targets[0]?.capabilities?.images?.status).toBe('limited');
  expect(ready.targets[0]?.capabilities?.storage?.status).toBe('limited');
  store.assetExplorer.disconnect(target.id);
  expect(store.snapshot().targets[0]?.capabilities?.assetRegistration?.status).toBe('unavailable');
  store.images.disconnect(target.id, 'Disposed');
  store.storage.disconnect(target.id);
  const disposed = store.snapshot();
  expect(disposed.targets[0]?.capabilities?.images?.status).toBe('unavailable');
  expect(disposed.targets[0]?.capabilities?.storage?.status).toBe('unavailable');
  target.status = 'disconnected';
  expect(
    Object.values(store.snapshot().registry?.runtimes[0]?.capabilities ?? {}).every(
      (report) => report.cause === 'disconnected',
    ),
  ).toBe(true);
});
it('rejects unsupported versions, missing capability keys and cross-workspace Metro edges', () => {
  const { store, project, target } = setup();
  project.metroEndpoints = ['http://127.0.0.1:8081'];
  target.metroEndpoint = project.metroEndpoints[0];
  const registry = store.snapshot().registry;
  if (!registry || !registry.runtimes[0] || !registry.metros[0]) throw new Error('No registry');
  expect(identityRegistrySchema.safeParse({ ...registry, version: 2 }).success).toBe(false);
  const runtime = registry.runtimes[0];
  expect(Object.keys(runtime.capabilities)).toHaveLength(runtimeCapabilityNames.length);
  expect(
    identityRegistrySchema.safeParse({ ...registry, runtimes: [{ ...runtime, capabilities: {} }] })
      .success,
  ).toBe(false);
  const second = imageProject('second');
  store.projects.set(second.workspaceId, second);
  const both = store.snapshot().registry;
  expect(
    identityRegistrySchema.safeParse({
      ...both,
      metros: [{ ...registry.metros[0], workspaceId: second.workspaceId }],
    }).success,
  ).toBe(false);
  expect(sdkHelloSchema.safeParse({ capabilityVersion: 2, type: 'hello' }).success).toBe(false);
});
it('negotiates optional SDK metadata over the authenticated socket without treating it as native evidence', async () => {
  const { store, project, target } = setup();
  store.targets.delete(target.id);
  const close = await startSdkServer(store);
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: store.endpoint },
      app: { id: 'com.example.app' },
    },
    runtimeMetadata: {
      platform: 'android',
      reactNativeVersion: '0.70.15',
      engine: 'hermes',
      workflow: 'bare',
    },
  });
  try {
    await expect.poll(() => store.targets.size).toBe(1);
    const snapshot = store.snapshot();
    expect(snapshot.registry?.runtimes[0]).toMatchObject({
      capabilityVersion: 1,
      metadata: { engine: 'hermes' },
      native: { status: 'unbound' },
    });
    expect(identityRegistrySchema.safeParse(snapshot.registry).success).toBe(true);
    logger.log('registry-event', { value: 1 });
    await expect.poll(() => store.snapshot().events.length).toBe(1);
    expect(store.snapshot().events[0]).toMatchObject({
      workspaceId: project.workspaceId,
      projectId: project.id,
      source: 'sdk',
    });
    logger.disconnect();
    await expect
      .poll(() => store.snapshot().registry?.runtimes[0]?.capabilities.console.cause)
      .toBe('disconnected');
  } finally {
    logger.disconnect();
    await close();
  }
});

it('rejects unsupported SDK capability versions and declared Expo Go handshakes before registration', async () => {
  const { store, project, target } = setup();
  store.targets.delete(target.id);
  const close = await startSdkServer(store);
  try {
    for (const extension of [
      { capabilityVersion: 2 },
      { capabilityVersion: 1, runtimeMetadata: { workflow: 'expo-go' } },
    ]) {
      const socket = new WebSocket(store.endpoint);
      const code = await new Promise<number>((resolve, reject) => {
        socket.on('error', reject);
        socket.on('open', () =>
          socket.send(
            JSON.stringify({
              type: 'hello',
              protocolVersion: 1,
              projectId: project.id,
              token: project.token,
              runtimeInstanceId: 'rejected',
              app: { id: 'com.example', name: 'Rejected' },
              ...extension,
            }),
          ),
        );
        socket.on('close', resolve);
      });
      expect(code).toBe(1008);
      expect(store.targets.size).toBe(0);
    }
  } finally {
    await close();
  }
});
