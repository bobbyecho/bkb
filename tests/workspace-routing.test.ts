import { once } from 'node:events';
import { expect, it } from 'vitest';
import { RefreshService } from '../packages/agent/src/refresh';
import { routingHarness } from './routing-harness';
type Routing = Awaited<ReturnType<typeof routingHarness>>;
type Client = Awaited<ReturnType<Routing['pair']>>;
it('isolates two worktrees/devices with matching names, app IDs, runtime nonces and PIDs through reconnect and removal', async () => {
  const harness = await routingHarness();
  const [leftProject, rightProject] = harness.projects;
  if (!leftProject || !rightProject) throw new Error('Missing projects');
  try {
    const left = await harness.pair(leftProject);
    const right = await harness.pair(rightProject);
    left.log(1, 'left SDK');
    right.log(1, 'right SDK');
    await expect.poll(() => harness.store.snapshot().events.length, { timeout: 3000 }).toBe(2);
    await Promise.all([
      harness.native.action({ ...left.action, operation: 'start' }),
      harness.native.action({ ...right.action, operation: 'start' }),
    ]);
    harness.driver.emit(left.action.deviceId, 'left native');
    harness.driver.emit(right.action.deviceId, 'right native');
    await expect.poll(() => harness.store.snapshot().events.length, { timeout: 3000 }).toBe(4);
    verifyOwnedEvents(harness, left, right);
    await verifyCommands(harness, left, right);
    const previous = harness.store.targets.get(left.targetId)?.connectionGeneration;
    const oldClosed = once(left.socket, 'close');
    const replacement = await harness.pair(leftProject);
    expect((await oldClosed)[0]).toBe(1008);
    expect(harness.store.targets.get(left.targetId)?.connectionGeneration).not.toBe(previous);
    await expect
      .poll(
        () => harness.store.nativeLogs.find((entry) => entry.targetId === left.targetId)?.status,
        { timeout: 3000 },
      )
      .toBe('unavailable');
    await harness.native.action({ ...replacement.action, operation: 'start' });
    harness.driver.emit(left.action.deviceId, 'queued before PID reuse');
    harness.driver.births.set(left.action.deviceId, 1);
    await expect
      .poll(
        () => harness.store.nativeLogs.find((entry) => entry.targetId === left.targetId)?.status,
        { timeout: 3000 },
      )
      .toBe('unavailable');
    expect(
      harness.store.snapshot().events.some((event) => event.name === 'queued before PID reuse'),
    ).toBe(false);
    expect(
      harness.store.nativeLogs.find((entry) => entry.targetId === right.targetId)?.status,
    ).toBe('active');
    harness.native.closeWorkspace(leftProject.workspaceId);
    harness.store.removeProject(leftProject.workspaceId);
    const revoked = once(replacement.socket, 'close');
    replacement.log(2, 'late removed SDK');
    expect((await revoked)[0]).toBe(1008);
    harness.driver.emit(left.action.deviceId, 'late removed native');
    right.log(2, 'right survives');
    harness.driver.emit(right.action.deviceId, 'right native survives');
    await expect
      .poll(
        () =>
          harness.store.snapshot().events.some((event) => event.name === 'right native survives'),
        { timeout: 3000 },
      )
      .toBe(true);
    expect(
      harness.store
        .snapshot()
        .events.every((event) => event.workspaceId === rightProject.workspaceId),
    ).toBe(true);
    expect(harness.store.snapshot().events.some((event) => event.name === 'right survives')).toBe(
      true,
    );
  } finally {
    await harness.close();
  }
});
async function verifyCommands(harness: Routing, left: Client, right: Client) {
  await expect(
    harness.native.action({
      ...right.action,
      workspaceId: left.project.workspaceId,
      operation: 'start',
    }),
  ).rejects.toThrow('current runtime');
  const refresh = new RefreshService(harness.store);
  const request = {
    scope: 'runtime' as const,
    workspaceId: left.project.workspaceId,
    targetId: right.targetId,
    runtimeInstanceId: 'same-runtime',
  };
  await expect(refresh.refresh(request)).rejects.toThrow('Runtime changed');
  expect(right.reloads()).toBe(0);
  await refresh.refresh({ ...request, workspaceId: right.project.workspaceId });
  expect(right.reloads()).toBe(1);
  expect(left.reloads()).toBe(0);
}

function verifyOwnedEvents(harness: Routing, left: Client, right: Client): void {
  for (const owner of [left, right]) {
    const events = harness.store
      .snapshot()
      .events.filter((event) => event.workspaceId === owner.project.workspaceId);
    expect(events.map((event) => event.name)).toEqual([
      owner.project.workspaceId + ' SDK',
      owner.project.workspaceId + ' native',
    ]);
    expect(events.every((event) => event.targetId === owner.targetId)).toBe(true);
    expect(
      events.every((event) => event.deviceId === owner.action.deviceId || event.source === 'sdk'),
    ).toBe(true);
    expect(JSON.stringify(events)).not.toContain('forged-');
  }
}
