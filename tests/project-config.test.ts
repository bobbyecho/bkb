import { createServer } from 'node:net';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startLocalListener } from '../packages/agent/src/local-listener';
import { inspectProject } from '../packages/agent/src/projects';
import { SessionStore } from '../packages/agent/src/store';

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const step of cleanup.splice(0)) await step();
});

async function appFolder(config?: unknown): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-project-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'orders', dependencies: { 'react-native': '0.70.15' } }),
  );
  if (config) await writeFile(join(root, 'bkb.config.json'), JSON.stringify(config));
  return root;
}

describe('adding a project that already has bkb.config.json', () => {
  it('adopts the project ID and token the file holds', async () => {
    const token = 'a'.repeat(64);
    const project = await inspectProject(await appFolder({ projectId: 'from-cli', token }));
    expect(project.id).toBe('from-cli');
    expect(project.token).toBe(token);
  });

  it('reads the token of the earlier file shape', async () => {
    const token = 'b'.repeat(64);
    const project = await inspectProject(
      await appFolder({ projectId: 'old', connection: { endpoint: 'ws://127.0.0.1:1', token } }),
    );
    expect(project.token).toBe(token);
  });

  it('creates a new ID and token without a file, and rejects a file without a project ID', async () => {
    const fresh = await inspectProject(await appFolder());
    expect(fresh.token).toMatch(/^[0-9a-f]{64}$/);
    await expect(inspectProject(await appFolder({ token: 'c'.repeat(64) }))).rejects.toThrow(
      'Invalid bkb.config.json',
    );
  });
});

describe('SDK listener port', () => {
  it('falls back to a saved random port when the preferred one is taken', async () => {
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    cleanup.push(() => new Promise<void>((resolve) => blocker.close(() => resolve())));
    const address = blocker.address();
    const taken = typeof address === 'object' && address ? address.port : 0;
    const directory = await mkdtemp(join(tmpdir(), 'bkb-listener-'));
    cleanup.push(() => rm(directory, { recursive: true, force: true }));
    await mkdir(directory, { recursive: true });
    const store = new SessionStore();
    const close = await startLocalListener(store, directory, taken);
    cleanup.push(close);
    expect(new URL(store.endpoint).port).not.toBe(String(taken));
  });

  it('uses the preferred port when it is free', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'bkb-listener-'));
    cleanup.push(() => rm(directory, { recursive: true, force: true }));
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const address = probe.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    await new Promise<void>((resolve) => probe.close(() => resolve()));
    const store = new SessionStore();
    cleanup.push(await startLocalListener(store, directory, port));
    expect(store.endpoint).toBe(`ws://127.0.0.1:${port}`);
  });
});
