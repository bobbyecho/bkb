import { mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { bkbEntry, configSource } = require('../packages/sdk/bkb-data.cjs') as {
  configSource: (
    root: string,
    configPath: string,
    options?: { env?: Record<string, string> },
  ) => string;
  bkbEntry: (
    root: string,
    projectId: unknown,
    options?: { env?: Record<string, string>; platform?: string; home?: string },
  ) => { token: string; endpoint?: string } | null;
};

async function directory(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

async function data(rows: unknown[]): Promise<{ BKB_DATA_DIR: string }> {
  const folder = await directory('bkb-data-');
  await writeFile(join(folder, 'projects.json'), JSON.stringify(rows));
  return { BKB_DATA_DIR: folder };
}

describe('the token BKB keeps for a project', () => {
  it('is found by the project folder and the ID of the file', async () => {
    const root = await directory('bkb-app-');
    const env = await data([
      { id: 'p', root, token: 'secret-token', listenerEndpoint: 'ws://127.0.0.1:50000' },
    ]);
    expect(bkbEntry(root, 'p', { env })).toEqual({
      token: 'secret-token',
      endpoint: 'ws://127.0.0.1:50000',
    });
  });

  it('is never lent by another clone with the same ID, nor found for another ID', async () => {
    const root = await directory('bkb-app-');
    const clone = await directory('bkb-clone-');
    const env = await data([{ id: 'p', root: clone, token: 'clone-token' }]);
    expect(bkbEntry(root, 'p', { env })).toBeNull();
    expect(bkbEntry(clone, 'other', { env })).toBeNull();
  });

  it('follows a symlink to the folder and is null without BKB data', async () => {
    const root = await directory('bkb-app-');
    const link = join(await directory('bkb-link-'), 'app');
    await symlink(root, link);
    const env = await data([{ id: 'p', root, token: 'secret-token' }]);
    expect(bkbEntry(link, 'p', { env })?.token).toBe('secret-token');
    const empty = { BKB_DATA_DIR: await directory('bkb-empty-') };
    expect(bkbEntry(root, 'p', { env: empty })).toBeNull();
  });
});

describe('the config expression the Babel plugin injects', () => {
  async function file(config: object): Promise<{ root: string; path: string }> {
    const root = await directory('bkb-babel-');
    const path = join(root, 'bkb.config.json');
    await writeFile(path, JSON.stringify(config));
    return { root, path };
  }

  it('hands the app BKB’s token and address while the file stays free of them', async () => {
    const { root, path } = await file({ projectId: 'p', android: { id: 'com.a.app' } });
    const env = await data([
      { id: 'p', root, token: 'secret-token-value', listenerEndpoint: 'ws://127.0.0.1:50000' },
    ]);
    const source = configSource(root, path, { env });
    expect(source).toBe(
      'Object.assign({}, {"token":"secret-token-value","connection":{"endpoint":"ws://127.0.0.1:50000"}}, require(' +
        JSON.stringify(path) +
        '))',
    );
  });

  it('pairs nothing where BKB does not know the project, or without the file', async () => {
    const { root, path } = await file({ projectId: 'p', android: { id: 'com.a.app' } });
    const env = await data([]);
    expect(configSource(root, path, { env })).toBe('null');
    expect(configSource(root, join(root, 'missing.json'), { env })).toBe('null');
  });

  it('still reads a file that holds its own token, for a project BKB does not know', async () => {
    const { root, path } = await file({ projectId: 'p', token: 'file-token', app: { id: 'a.b' } });
    const env = await data([]);
    expect(configSource(root, path, { env })).toBe('require(' + JSON.stringify(path) + ')');
  });
});
