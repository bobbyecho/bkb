import { mkdir, mkdtemp, readFile, readdir, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { RegistrationInbox } from '../packages/agent/src/registration-inbox';
import { inspectProject } from '../packages/agent/src/projects';
import {
  parseRegistration,
  pendingRegistrations,
  requestRegistration,
} from '../packages/agent/src/registrations';
import { runCli } from '../packages/cli/src/main';
import { runImport } from '../packages/cli/src/init';
import type { InitContext } from '../packages/cli/src/init/context';

const TOKEN = 'a'.repeat(64);

async function directory(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

describe('registration requests', () => {
  it('make a round trip through the data folder', async () => {
    const data = await directory('bkb-data-');
    await requestRegistration(data, { root: '/work/orders', token: TOKEN });
    const pending = await pendingRegistrations(data);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.request).toEqual({ root: '/work/orders', token: TOKEN });
  });

  it('accept only an absolute folder and a well-formed token', () => {
    expect(parseRegistration({ root: 'relative/path' })).toBeUndefined();
    expect(parseRegistration({ root: 7 })).toBeUndefined();
    expect(parseRegistration({ root: '/work/orders', token: 'short' })).toEqual({
      root: '/work/orders',
    });
  });
});

describe('the registration inbox', () => {
  it('handles what is waiting at start, and what arrives while it runs', async () => {
    const data = await directory('bkb-data-');
    await requestRegistration(data, { root: '/work/first' });
    const notices: string[] = [];
    const register = vi.fn((request: { root: string }) =>
      Promise.resolve({ message: `Added ${request.root}` }),
    );
    const inbox = new RegistrationInbox(data, register, (message) => notices.push(message));
    inbox.start();
    try {
      await vi.waitFor(() => expect(notices).toContain('Added /work/first'), { timeout: 3000 });
      await requestRegistration(data, { root: '/work/second' });
      await vi.waitFor(() => expect(notices).toContain('Added /work/second'), { timeout: 3000 });
      expect(await readdir(join(data, 'registrations'))).toEqual([]);
    } finally {
      inbox.close();
    }
  });

  it('drops an invalid request and reports a failed one', async () => {
    const data = await directory('bkb-data-');
    await mkdir(join(data, 'registrations'), { recursive: true });
    await writeFile(join(data, 'registrations', 'bad.json'), '{"root": 7}');
    await requestRegistration(data, { root: '/work/broken' });
    const notices: string[] = [];
    const inbox = new RegistrationInbox(
      data,
      () =>
        Promise.reject(new Error('Choose an application folder with a react-native dependency.')),
      (message) => notices.push(message),
    );
    await inbox.process();
    expect(notices).toContain('A registration request was not valid and was dropped.');
    expect(notices.some((notice) => notice.startsWith('Could not add /work/broken'))).toBe(true);
    expect(await readdir(join(data, 'registrations'))).toEqual([]);
  });
});

async function project(files: Record<string, string>): Promise<string> {
  const root = await directory('bkb-clone-');
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'orders', dependencies: { 'react-native': '0.76.0' } }),
  );
  for (const [name, content] of Object.entries(files)) await writeFile(join(root, name), content);
  return root;
}

function importContext(
  root: string,
  data: string,
  changes: Partial<InitContext> = {},
): InitContext {
  return {
    root,
    yes: true,
    dryRun: false,
    force: false,
    env: { BKB_DATA_DIR: data },
    platform: 'darwin',
    home: root,
    confirm: () => Promise.resolve(true),
    install: () => Promise.resolve({ ok: true }),
    ...changes,
  };
}

describe('bkb import', () => {
  it('asks BKB to add a project that has its file, and writes nothing in the project', async () => {
    const data = await directory('bkb-data-');
    const root = await project({ 'bkb.config.json': '{"projectId":"p","name":"Orders"}' });
    const result = await runImport(importContext(root, data));
    expect(result).toMatchObject({ ok: true, command: 'import', changedFiles: [] });
    const [request] = await pendingRegistrations(data);
    expect(request?.request?.root).toBe(await realpath(root));
    expect(await readFile(join(root, 'bkb.config.json'), 'utf8')).toBe(
      '{"projectId":"p","name":"Orders"}',
    );
  });

  it('carries the token an older file held, and asks for nothing when BKB has the project', async () => {
    const data = await directory('bkb-data-');
    const root = await project({
      'bkb.config.json': JSON.stringify({ projectId: 'p', token: TOKEN }),
    });
    await runImport(importContext(root, data));
    expect((await pendingRegistrations(data))[0]?.request?.token).toBe(TOKEN);
    const held = await directory('bkb-data-');
    await writeFile(
      join(held, 'projects.json'),
      JSON.stringify([{ root: await realpath(root), metroEndpoints: [] }]),
    );
    const again = await runImport(importContext(root, held));
    expect(again.steps[0]?.status).toBe('unchanged');
    expect(await pendingRegistrations(held)).toEqual([]);
  });

  it('does not ask twice while a request waits', async () => {
    const data = await directory('bkb-data-');
    const root = await project({ 'bkb.config.json': '{"projectId":"p"}' });
    await runImport(importContext(root, data));
    const again = await runImport(importContext(root, data));
    expect(again.steps[0]?.status).toBe('unchanged');
    expect(await pendingRegistrations(data)).toHaveLength(1);
  });

  it('writes nothing in a dry run and refuses a folder without the file', async () => {
    const data = await directory('bkb-data-');
    const root = await project({ 'bkb.config.json': '{"projectId":"p"}' });
    await runImport(importContext(root, data, { dryRun: true }));
    expect(await pendingRegistrations(data)).toEqual([]);
    const bare = await project({});
    await expect(runImport(importContext(bare, data))).rejects.toThrow('Run: npx @bkbdev/cli init');
  });

  it('is also spelled register', async () => {
    const data = await directory('bkb-data-');
    const root = await project({ 'bkb.config.json': '{"projectId":"p"}' });
    const out: string[] = [];
    const code = await runCli(['register', root, '--json'], {
      cwd: root,
      env: { BKB_DATA_DIR: data },
      platform: 'darwin',
      version: '1.0.0',
      stdout: (text) => out.push(text),
      stderr: () => undefined,
    });
    expect(code).toBe(0);
    expect(JSON.parse(out.join(''))).toMatchObject({ command: 'import', ok: true });
  });
});

describe('adding a project to BKB', () => {
  it('keeps the token an earlier file held and takes the name from the file', async () => {
    const root = await project({
      'bkb.config.json': JSON.stringify({ projectId: 'p', name: 'Nexa Cashier' }),
    });
    const added = await inspectProject(root, TOKEN);
    expect(added).toMatchObject({ id: 'p', name: 'Nexa Cashier', token: TOKEN });
  });

  it('resolves a symlinked folder to the real one', async () => {
    const root = await project({ 'bkb.config.json': '{"projectId":"p"}' });
    const link = join(await directory('bkb-link-'), 'app');
    await symlink(root, link);
    expect((await inspectProject(link)).root).toBe(await realpath(root));
  });
});
