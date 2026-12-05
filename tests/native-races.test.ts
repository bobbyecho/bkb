import assert from 'node:assert/strict';
import { expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { NativeService } from '../packages/agent/src/native/service';
import { fixtureProject, fixtureTarget } from './project-harness';
function raceHarness() {
  const store = new SessionStore();
  const workspaces = ['left', 'right'].map((id) => {
    const project = fixtureProject(id);
    const target = { ...fixtureTarget(id), appId: 'com.example.shared' };
    store.projects.set(id, project);
    store.targets.set(target.id, target);
    return { project, target };
  });
  store.devices = [
    {
      id: 'android:test',
      name: 'Test',
      platform: 'android',
      kind: 'emulator',
      status: 'connected',
    },
  ];
  const receivers = new Set<(line: string) => void>();
  const validations: Array<(valid: boolean) => void> = [];
  const service = new NativeService(store, {
    inspect: () =>
      Promise.resolve({
        id: 'proof',
        deviceId: 'android:test',
        platform: 'android',
        appId: 'com.example.shared',
        pid: 42,
        identity: 'boot:uid:birth',
        verifiedAt: 1,
      }),
    valid: () =>
      new Promise<boolean>((resolve) => {
        validations.push(resolve);
      }),
    stream: (_binding, receive) => {
      receivers.add(receive);
      return () => {
        receivers.delete(receive);
      };
    },
  });
  for (const { project, target } of workspaces)
    store.nativePeers.set(target.id, {
      project,
      target,
      send: (message) => {
        assert(message && typeof message === 'object' && 'nonce' in message);
        for (const receive of receivers)
          receive('1700000000.1 42 42 I ReactNativeJS: BKB_BINDING_V1:' + String(message.nonce));
      },
    });
  return { store, service, workspaces, validations };
}
it('rejects process validation that completes after its owning socket target was replaced', async () => {
  const harness = raceHarness();
  const owner = harness.workspaces[0];
  if (!owner) throw new Error('Missing owner');
  try {
    const pending = harness.service.action({
      operation: 'verify',
      workspaceId: owner.project.workspaceId,
      targetId: owner.target.id,
      deviceId: 'android:test',
    });
    const rejected = expect(pending).rejects.toThrow('changed');
    await expect.poll(() => harness.validations.length).toBe(1);
    const replacement = { ...owner.target };
    harness.store.targets.set(replacement.id, replacement);
    harness.store.nativePeers.set(replacement.id, {
      target: replacement,
      project: owner.project,
      send: () => undefined,
    });
    harness.validations[0]?.(true);
    await rejected;
    expect('binding' in replacement).toBe(false);
    expect(harness.store.nativeLogs[0]?.status).toBe('unavailable');
  } finally {
    harness.service.close();
  }
});
it('allows only one workspace to claim a process when both nonce proofs finish concurrently', async () => {
  const harness = raceHarness();
  try {
    const pending = harness.workspaces.map(({ project, target }) =>
      harness.service.action({
        operation: 'start',
        workspaceId: project.workspaceId,
        targetId: target.id,
        deviceId: 'android:test',
      }),
    );
    const settled = Promise.allSettled(pending);
    await expect.poll(() => harness.validations.length).toBe(2);
    for (const release of harness.validations) release(true);
    const results = await settled;
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(harness.store.nativeLogs.filter((session) => session.status === 'active')).toHaveLength(
      1,
    );
    expect(harness.workspaces.filter(({ target }) => 'binding' in target)).toHaveLength(1);
  } finally {
    harness.service.close();
  }
});
