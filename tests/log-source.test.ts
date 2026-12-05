import { afterEach, expect, it } from 'vitest';
import { mkdtemp, writeFile, mkdir, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { LogSourceService } from '../apps/desktop/src/main/log-source';
import { stackFrames } from '../apps/desktop/src/main/stack-frames';
import { SessionStore } from '../packages/agent/src/store';
import { defaultNavigationPreferences } from '../packages/protocol/src';
import { fixtureProject, fixtureTarget } from './project-harness';
const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});
async function harness() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'bkb-source-')));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'Source file (copy).tsx');
  await writeFile(file, 'first line\nsecond line\n');
  const store = new SessionStore();
  const project = { ...fixtureProject(), root };
  const target = fixtureTarget();
  store.projects.set(project.workspaceId, project);
  store.targets.set(target.id, target);
  const request = {
    workspaceId: project.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    eventId: 'event',
  };
  const calls: Array<{ command: string; args: string[] }> = [];
  const service = new LogSourceService(
    () => Promise.resolve(store.snapshot()),
    () => Promise.resolve(defaultNavigationPreferences(true).editor),
    (command, args) => {
      calls.push({ command, args });
      return Promise.resolve();
    },
  );
  const event = (stack: string): void =>
    store.addEvent({
      ...request,
      projectId: project.id,
      sequence: 1,
      timestamp: Date.now(),
      channel: 'console',
      source: 'sdk',
      name: 'Failure',
      kind: 'log',
      level: 'error',
      payload: { stack },
      tags: {},
    });
  return { root, file, store, project, target, request, calls, service, event };
}
it('parses V8/Hermes stack hints with spaces, scoped paths and bytecode column conventions', () => {
  expect(
    stackFrames({
      stack:
        'Error\n at fn (/project/foo (copy)/App.tsx:2:3)\nhandler@/project/node_modules/@scope/App.js:4:5\n at fn (address at http://localhost:8081/index.bundle:1:0)\n at anonymous (http://localhost:8081/index.bundle//&platform=android:4093:25)',
    }),
  ).toEqual([
    { file: '/project/foo (copy)/App.tsx', line: 2, column: 3 },
    { file: '/project/node_modules/@scope/App.js', line: 4, column: 5 },
    { file: 'http://localhost:8081/index.bundle', line: 1, column: 1 },
    { file: 'http://localhost:8081/index.bundle//&platform=android', line: 4093, column: 25 },
  ]);
});
it('opens only a retained authorized frame and refuses content changes, Clear ', async () => {
  const test = await harness();
  test.event('Error\n at fn (' + test.file + ':2:3)');
  const result = await test.service.inspect(test.request);
  const frame = result.frames[0];
  if (!frame) throw new Error(result.unavailable.join(' '));
  await test.service.open(frame.id);
  expect(test.calls).toEqual([{ command: 'code', args: ['--goto', test.file + ':2:3'] }]);
  await writeFile(test.file, 'first line\nchanged line\n');
  await expect(test.service.open(frame.id)).rejects.toThrow('Source changed');
  test.store.clearEvents({
    workspaceId: test.project.workspaceId,
    targetId: 'all',
    deviceId: 'all',
    metroEndpoint: 'all',
    layer: 'console',
  });
  await expect(test.service.open(frame.id)).rejects.toThrow('no longer');
  expect(test.calls).toHaveLength(1);
});
it('uses only the registered workspace Metro and converts its zero-based source column', async () => {
  const test = await harness();
  const requests: string[] = [];
  const server = createServer((request, response) => {
    // BKB checks that the port is a running Metro before it posts the frame.
    if (request.url === '/status') return void response.end('packager-status:running');
    requests.push(request.url ?? '');
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ stack: [{ file: test.file, lineNumber: 2, column: 2 }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanup.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No address');
  const endpoint = 'http://127.0.0.1:' + address.port;
  test.project.metroEndpoints = [endpoint];
  test.event('at fn (' + endpoint + '/index.bundle//&platform=android:10:5)');
  const result = await test.service.inspect(test.request);
  expect(result.frames[0]).toMatchObject({
    file: test.file,
    line: 2,
    column: 3,
    basis: 'live-metro',
  });
  expect(requests).toEqual(['/symbolicate']);
  test.project.metroEndpoints = [];
  if (!result.frames[0]) throw new Error('No frame');
  await expect(test.service.open(result.frames[0].id)).rejects.toThrow('registration changed');
  // Without a saved endpoint the frame's own loopback Metro still symbolicates it.
  const unsaved = await test.service.inspect(test.request);
  expect(unsaved.frames[0]).toMatchObject({ file: test.file, line: 2, basis: 'live-metro' });
  expect(requests).toHaveLength(2);
});
it('allows declared monorepo libraries but rejects another registered workspace ', async () => {
  const test = await harness();
  await writeFile(join(test.root, 'package.json'), JSON.stringify({ workspaces: ['packages/*'] }));
  const app = join(test.root, 'packages/app');
  const library = join(test.root, 'packages/library');
  await mkdir(app, { recursive: true });
  await mkdir(library, { recursive: true });
  const file = join(library, 'Shared.ts');
  await writeFile(file, 'shared source\n');
  test.project.root = app;
  test.event('at fn (' + file + ':1:1)');
  expect((await test.service.inspect(test.request)).frames).toHaveLength(1);
  test.store.projects.set('other', { ...fixtureProject('other'), root: library });
  expect((await test.service.inspect(test.request)).unavailable.join(' ')).toContain(
    'another registered workspace',
  );
});
it('rejects a Metro response that arrives after its event has been cleared', async () => {
  const test = await harness();
  let release = (): void => {};
  let received = (): void => {};
  const arrived = new Promise<void>((resolve) => {
    received = resolve;
  });
  const server = createServer((_request, response) => {
    release = () =>
      response.end(JSON.stringify({ stack: [{ file: test.file, lineNumber: 2, column: 2 }] }));
    received();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanup.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No address');
  const endpoint = 'http://127.0.0.1:' + address.port;
  test.project.metroEndpoints = [endpoint];
  test.event('at fn (' + endpoint + '/index.bundle:10:5)');
  const pending = test.service.inspect(test.request);
  const rejected = expect(pending).rejects.toThrow('no longer');
  await arrived;
  test.store.clearEvents({
    workspaceId: test.project.workspaceId,
    targetId: 'all',
    deviceId: 'all',
    metroEndpoint: 'all',
    layer: 'console',
  });
  release();
  await rejected;
  expect(test.calls).toHaveLength(0);
});
