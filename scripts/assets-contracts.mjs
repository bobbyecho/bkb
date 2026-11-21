import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, readdir, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createAssetFixture } from './assets-test-fixture.mjs';
const { AssetsWorkbench } = createRequire(import.meta.url)('../apps/desktop/dist/assets-tools.cjs');
const worker = resolve('apps/desktop/dist/assets-analyze.cjs');
async function eventually(operation, predicate) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const result = await operation();
    if (predicate(result)) return result;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('Asset contract condition timed out.');
}
async function workspace() {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-assets-contract-')));
  const first = await createAssetFixture(directory, 'first');
  const second = await createAssetFixture(directory, 'second');
  const projects = new Map([
    [first.project.workspaceId, first.project],
    [second.project.workspaceId, second.project],
  ]);
  const jobs = join(directory, 'jobs');
  const service = new AssetsWorkbench(jobs, worker, async (id) => projects.get(id));
  return {
    directory,
    first,
    second,
    projects,
    jobs,
    service,
    close: async () => {
      await service.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
async function completed(service, workspaceId, jobId) {
  const state = await eventually(
    () => service.state(workspaceId),
    (state) => state.jobs.find((job) => job.id === jobId)?.status !== 'running',
  );
  const job = state.jobs.find((job) => job.id === jobId);
  assert.equal(job.status, 'completed', job.error);
  await service.cancel(workspaceId, jobId);
  return state.snapshots.find((snapshot) => snapshot.id === job.snapshotId);
}
test('worker import/generation retain isolated snapshots and clean owned build directories', async () => {
  const context = await workspace();
  const { service, first, second } = context;
  try {
    const id = await service.import(first.project.workspaceId, first.manifest);
    const snapshot = await completed(service, first.project.workspaceId, id);
    assert.equal(snapshot.moduleCount, 1);
    assert.equal(snapshot.duplicateFileCount, 2);
    await assert.rejects(
      () =>
        service.page({
          workspaceId: second.project.workspaceId,
          snapshotId: snapshot.id,
          mode: 'module',
          search: '',
          offset: 0,
        }),
      /unavailable/,
    );
    await assert.rejects(() => service.cancel(second.project.workspaceId, id), /belong/);
    const generated = await service.generate({
      workspaceId: first.project.workspaceId,
      node: process.execPath,
      entry: 'index.js',
      platform: 'android',
      dev: false,
    });
    const next = await completed(service, first.project.workspaceId, generated);
    assert.equal(next.moduleCount, 55);
    const page = await service.page({
      workspaceId: first.project.workspaceId,
      snapshotId: next.id,
      mode: 'module',
      search: '',
      offset: 0,
    });
    assert.equal(page.rows.length, 50);
    assert.equal(page.nextOffset, 50);
    assert.deepEqual(await readdir(context.jobs), []);
    await service.forget(first.project.workspaceId, snapshot.id);
    await assert.rejects(
      () =>
        service.page({
          workspaceId: first.project.workspaceId,
          snapshotId: snapshot.id,
          mode: 'module',
          search: '',
          offset: 0,
        }),
      /unavailable/,
    );
  } finally {
    await context.close();
  }
});
test('replacement/removal invalidates late worker results without crossing worktrees', async () => {
  const context = await workspace();
  const { service, first } = context;
  try {
    const job = await service.import(first.project.workspaceId, first.manifest);
    context.projects.set(first.project.workspaceId, {
      ...first.project,
      token: 'replacement-registration',
    });
    const state = await eventually(
      () => service.state(first.project.workspaceId),
      (state) => state.jobs.find((entry) => entry.id === job)?.status !== 'running',
    );
    assert.equal(state.jobs.find((entry) => entry.id === job).status, 'failed');
    assert.equal(state.snapshots.length, 0);
    await service.import(first.project.workspaceId, first.manifest);
    await service.removeWorkspace(first.project.workspaceId);
    assert.deepEqual(await service.state(first.project.workspaceId), { snapshots: [], jobs: [] });
    assert.deepEqual(await readdir(context.jobs), []);
  } finally {
    await context.close();
  }
});
test('cancellation reaps the owned CLI group and descendants without stopping another process', async () => {
  const context = await workspace();
  const control = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
  try {
    const id = await context.service.generate({
      workspaceId: context.first.project.workspaceId,
      node: process.execPath,
      entry: 'slow.js',
      platform: 'android',
      dev: false,
    });
    const heartbeat = join(context.first.root, 'child-heartbeat');
    await eventually(() => readFile(heartbeat, 'utf8').catch(() => ''), Boolean);
    const pids = JSON.parse(await readFile(join(context.first.root, 'bundle-pids.json'), 'utf8'));
    await context.service.cancel(context.first.project.workspaceId, id);
    const state = await context.service.state(context.first.project.workspaceId);
    assert.equal(state.jobs.find((job) => job.id === id).status, 'cancelled');
    assert.equal(state.snapshots.length, 0);
    assert.throws(() => process.kill(pids.parent, 0));
    process.kill(control.pid, 0);
    const stopped = await readFile(heartbeat, 'utf8');
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(await readFile(heartbeat, 'utf8'), stopped);
    assert.deepEqual(await readdir(context.jobs), []);
  } finally {
    const closed = once(control, 'close');
    control.kill('SIGKILL');
    await closed;
    await context.close();
  }
});
