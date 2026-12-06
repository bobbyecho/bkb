import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { createReadStream, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { DatabaseSync } from 'node:sqlite';
import { sqliteFilesStateSchema } from '../packages/protocol/src/sqlite-files';
import { writeStreamTo } from '../packages/agent/src/sqlite/android-sandbox';
import { RELIST_MS } from '../packages/agent/src/sqlite/file-session';
import { SqliteFiles } from '../packages/agent/src/sqlite/files';
import { containerSandbox } from '../packages/agent/src/sqlite/simulator-sandbox';
import type { NativeBinding } from '../packages/protocol/src';
import type { Device, Project, Target } from '../packages/protocol/src/models';
import { fixtureProject, fixtureTarget } from './project-harness';
import { temporaryFolder, walDatabase } from './sqlite-file-harness';

const binding: NativeBinding = {
  id: 'b',
  deviceId: 'ios:00000000-0000-0000-0000-000000000000',
  platform: 'ios',
  appId: 'com.example.app',
  pid: 1,
  identity: 'x',
  verifiedAt: 1,
};
const project: Project = fixtureProject();
let target: Target;
let sandbox: ReturnType<typeof temporaryFolder>;
let app: DatabaseSync;
let check: () => void;
let files: SqliteFiles;
let changed: Mock<() => void>;
let opened: number;

const scope = (patch: Partial<Record<string, string>> = {}) => ({
  kind: 'runtime' as const,
  projectId: target.projectId,
  workspaceId: target.workspaceId,
  targetId: target.id,
  runtimeInstanceId: target.runtimeInstanceId,
  ...patch,
});
const state = () => files.snapshot()[0];
const ready = () => expect.poll(() => state()?.status).toBe('ready');

beforeEach(() => {
  sandbox = temporaryFolder('bkb-sqlite-app-');
  app = walDatabase(sandbox.path);
  app.exec(
    'CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT); INSERT INTO items (name) VALUES (1);',
  );
  writeFileSync(join(sandbox.path, 'secret.db'), 'not a database at all');
  target = { ...fixtureTarget(), binding };
  changed = vi.fn();
  opened = 0;
  files = new SqliteFiles(
    new Map([[target.id, target]]),
    new Map([[project.workspaceId, project]]),
    (): Device[] => [],
    changed,
    () => {
      opened += 1;
      const source = containerSandbox(sandbox.path);
      return Promise.resolve({
        ...source,
        // Streamed like Android's `adb exec-out run-as cat`, where an unhandled write error
        // used to stop the agent.
        copy: (path, destination) =>
          writeStreamTo(createReadStream(join(sandbox.path, path)), destination),
        watch: (_paths, onChange) => {
          check = onChange;
          return () => undefined;
        },
      });
    },
  );
});

afterEach(() => {
  files.close();
  app.close();
  sandbox.remove();
});

it('lists the sandbox, copies the database and lists a header-less one as not readable', async () => {
  await files.action({ scope: scope(), operation: 'watch' });
  await ready();
  const listed = sqliteFilesStateSchema.parse(state());
  expect(listed.files.map((file) => [file.name, file.readable, file.revision])).toEqual([
    ['app.db', true, 1],
    ['secret.db', false, 0],
  ]);
  expect(listed.files[1]?.reason).toMatch(/no SQLite header/);
  const unreadable = listed.files[1]?.fileId ?? '';
  const refused = await files.action({
    scope: scope(),
    operation: 'read-schema',
    fileId: unreadable,
  });
  expect(refused?.outcome === 'refused' && refused.reason).toMatch(/no SQLite header/);
  const database = listed.files[0]?.fileId ?? '';
  await expect(
    files.action({ scope: scope(), operation: 'read-schema', fileId: database }),
  ).resolves.toMatchObject({
    outcome: 'schema',
    tables: [{ name: 'items', rowCount: 1 }],
  });
});

it('copies again when the app writes, and the next read sees the new row', async () => {
  await files.action({ scope: scope(), operation: 'watch' });
  await ready();
  const fileId = state()?.files[0]?.fileId ?? '';
  app.exec("INSERT INTO items (name) VALUES ('second')");
  changed.mockClear();
  check();
  await expect.poll(() => state()?.files[0]?.revision).toBe(2);
  expect(changed).toHaveBeenCalled();
  const page = await files.action({
    scope: scope(),
    operation: 'read-rows',
    fileId,
    table: 'items',
    offset: 0,
    limit: 10,
  });
  expect(page).toMatchObject({ outcome: 'rows', nextOffset: null });
  if (page?.outcome === 'rows') expect(page.rows).toHaveLength(2);
});

it('keeps one watch per runtime and deletes the copies on unwatch', async () => {
  await files.action({ scope: scope(), operation: 'watch' });
  await files.action({ scope: scope(), operation: 'watch' });
  await ready();
  expect(opened).toBe(1);
  await files.action({ scope: scope(), operation: 'unwatch' });
  expect(files.snapshot()).toEqual([]);
  await expect(
    files.action({ scope: scope(), operation: 'read-schema', fileId: 'x' }),
  ).resolves.toEqual({ outcome: 'refused', reason: 'Open the SQLite tool first.' });
});

it('ends the watch and deletes the copies when the app disconnects or the agent stops', async () => {
  await files.action({ scope: scope(), operation: 'watch' });
  await ready();
  const copyRoot = (files as unknown as { root: string }).root;
  expect(readdirSync(copyRoot)).toHaveLength(1);
  await files.disconnect(target.id);
  expect(readdirSync(copyRoot)).toHaveLength(0);
  await files.action({ scope: scope(), operation: 'watch' });
  await ready();
  files.close();
  expect(existsSync(copyRoot)).toBe(false);
  expect(files.snapshot()).toEqual([]);
});

it('clear copies everything again from the start', async () => {
  await files.action({ scope: scope(), operation: 'watch' });
  await ready();
  await files.action({ scope: scope(), operation: 'clear' });
  await ready();
  expect(opened).toBe(2);
  expect(state()?.files[0]?.revision).toBe(1);
});

it('refuses a request for another runtime and explains an app without a device', async () => {
  await expect(
    files.action({ scope: scope({ runtimeInstanceId: 'old' }), operation: 'watch' }),
  ).rejects.toThrow('The request must name the current exact runtime.');
  delete target.binding;
  await files.action({ scope: scope(), operation: 'watch' });
  await expect.poll(() => state()?.status).toBe('unavailable');
  expect(state()?.reason).toBe('BKB has not matched this app to its device yet.');
});

it('survives the tool mounting twice: a watch that ends while it copies never writes again', async () => {
  // StrictMode in development sends watch, unwatch and watch at once.
  await files.action({ scope: scope(), operation: 'watch' });
  await files.action({ scope: scope(), operation: 'unwatch' });
  await files.action({ scope: scope(), operation: 'watch' });
  await ready();
  expect(state()?.files[0]?.readable).toBe(true);
  const copyRoot = (files as unknown as { root: string }).root;
  await expect.poll(() => readdirSync(copyRoot)).toHaveLength(1);
});

it('rejects a copy whose folder is gone instead of stopping the agent', async () => {
  const missing = join(sandbox.path, 'deleted-folder', 'copy.db');
  await expect(writeStreamTo(Readable.from(['bytes']), missing)).rejects.toThrow(/ENOENT/);
  const kept = join(sandbox.path, 'copy.db');
  await writeStreamTo(Readable.from(['abc', 'def']), kept);
  expect(readFileSync(kept, 'utf8')).toBe('abcdef');
});

it('tries the sandbox again after a failed first attempt instead of staying unavailable', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  try {
    let attempts = 0;
    const retrying = new SqliteFiles(
      new Map([[target.id, target]]),
      new Map([[project.workspaceId, project]]),
      (): Device[] => [],
      changed,
      () => {
        attempts += 1;
        if (attempts === 1) return Promise.reject(new Error('adb: device offline'));
        return Promise.resolve(containerSandbox(sandbox.path));
      },
    );
    await retrying.action({ scope: scope(), operation: 'watch' });
    await expect.poll(() => retrying.snapshot()[0]?.status).toBe('unavailable');
    expect(retrying.snapshot()[0]?.reason).toBe('adb: device offline');
    await vi.advanceTimersByTimeAsync(RELIST_MS);
    await expect.poll(() => retrying.snapshot()[0]?.status).toBe('ready');
    expect(retrying.snapshot()[0]?.files[0]?.readable).toBe(true);
    retrying.close();
  } finally {
    vi.useRealTimers();
  }
});
