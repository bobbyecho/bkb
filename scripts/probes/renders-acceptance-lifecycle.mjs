import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { resolve } from 'node:path';
import { waitFor } from './process.mjs';
import { navigateTo } from '../desktop-navigation.mjs';
export async function verifyRenderLifecycle(context) {
  const { agent, step } = context,
    page = agent.page,
    original = context.session;
  await verifyContextSwitches(context);
  await verifyReload(context);
  const disposed = await step('dispose');
  assert(disposed.payload.restoredHooks);
  assert.equal(disposed.payload.boxes.length, 0);
  const after = await step('prop');
  assert.equal(after.events.length, 0);
  await page.getByRole('button', { name: 'Stop tracking', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start tracking', exact: true })).toBeEnabled();
  await navigateTo(page, 'Console');
  return {
    deviceFilterStopped: true,
    workspaceSwitchStopped: true,
    reloadReplacedRuntime: true,
    staleRuntimeRejected: true,
    newBaselineCount: 1,
    disposedHooksRestored: true,
    disposedNoEvents: true,
    oldRuntime: original.runtimeInstanceId,
    newRuntime: context.session.runtimeInstanceId,
  };
}

async function verifyContextSwitches(context) {
  const { agent, step, fixture, serial } = context,
    page = agent.page,
    original = context.session;
  await page.getByLabel('Device', { exact: true }).selectOption('unbound');
  await waitFor(
    () => agent.snapshot(),
    (state) =>
      state.renders.find((session) => session.targetId === original.targetId)?.state.status ===
      'idle',
  );
  const switched = await step('inspect');
  assert.equal(switched.payload.boxes.length, 0);
  await page.getByLabel('Device', { exact: true }).selectOption('android:' + serial);
  await page.getByLabel('App / runtime', { exact: true }).selectOption(original.targetId);
  await agent.start();
  await step('geometryTick');
  const other = await agent.request({
    type: 'add-project',
    root: resolve('fixtures', fixture.name === 'rn-070' ? 'rn-062' : 'rn-070'),
  });
  const foreign = other.projects.find((project) => project.workspaceId !== original.workspaceId);
  assert(foreign);
  await page.getByLabel('Project', { exact: true }).selectOption(foreign.workspaceId);
  await waitFor(
    () => agent.snapshot(),
    (state) =>
      state.renders.find((session) => session.targetId === original.targetId)?.state.status ===
      'idle',
  );
  const projectSwitch = await step('inspect');
  assert.equal(projectSwitch.payload.boxes.length, 0);
  await page.getByLabel('Project', { exact: true }).selectOption(original.workspaceId);
  await page.getByLabel('Device', { exact: true }).selectOption('android:' + serial);
  await page.getByLabel('App / runtime', { exact: true }).selectOption(original.targetId);
  await agent.start();
  await step('geometryTick');
}

async function verifyReload(context) {
  const { agent, step } = context,
    page = agent.page,
    original = context.session;
  context.setCommand('idle');
  await agent.request({
    type: 'refresh',
    request: {
      scope: 'runtime',
      workspaceId: original.workspaceId,
      targetId: original.targetId,
      runtimeInstanceId: original.runtimeInstanceId,
    },
  });
  const replaced = await waitFor(
    () => agent.snapshot(),
    (state) =>
      state.renders.some(
        (session) =>
          session.workspaceId === original.workspaceId &&
          session.runtimeInstanceId !== original.runtimeInstanceId &&
          state.targets.some(
            (target) => target.id === session.targetId && target.status === 'connected',
          ),
      ),
  );
  context.session = replaced.renders.find(
    (session) =>
      session.workspaceId === original.workspaceId &&
      session.runtimeInstanceId !== original.runtimeInstanceId &&
      replaced.targets.some(
        (target) => target.id === session.targetId && target.status === 'connected',
      ),
  );
  assert(context.session);
  assert.equal(context.session.state.status, 'idle');
  assert.equal(context.session.baselineId, null);
  await assert.rejects(
    agent.request({
      type: 'renders',
      action: {
        workspaceId: original.workspaceId,
        targetId: original.targetId,
        runtimeInstanceId: original.runtimeInstanceId,
        operation: 'start',
        baselineId: 'stale',
      },
    }),
  );
  await page.getByLabel('Device', { exact: true }).selectOption('all');
  await page.getByLabel('App / runtime', { exact: true }).selectOption(context.session.targetId);
  await agent.start();
  const fresh = await step('hook');
  assert.equal(fresh.events.find((event) => event.displayName === 'HookLeaf')?.renderCount, 1);
  assert.equal(fresh.payload.boxes.length, 0);
}
