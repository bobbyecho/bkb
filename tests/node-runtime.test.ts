import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { requestedNodeVersion, resolveNode } from '../packages/agent/src/node-runtime';

const versions: Record<string, string[]> = {
  '/home/.nvm/versions/node': ['v16.20.2', 'v16.4.0', 'v22.17.0'],
  '/home/.volta/tools/image/node': ['18.20.8'],
};
const finder = (pathValue = ''): Parameters<typeof resolveNode>[1] => ({
  home: '/home',
  pathValue,
  exists: (path: string) => path.endsWith('/node') && !path.startsWith('/missing'),
  list: (directory: string) => versions[directory] ?? [],
});

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-node-'));
  for (const [name, content] of Object.entries(files)) await writeFile(join(root, name), content);
  return root;
}

describe('node runtime', () => {
  it('reads the requested version from .nvmrc or .tool-versions', async () => {
    expect(await requestedNodeVersion(await project({ '.nvmrc': 'v16\n' }))).toBe('16');
    expect(
      await requestedNodeVersion(await project({ '.tool-versions': 'nodejs 18.20.8\n' })),
    ).toBe('18.20.8');
  });

  it('picks the highest installed match across managers', async () => {
    const node = await resolveNode(await project({ '.nvmrc': '16' }), finder());
    expect(node).toEqual({
      path: '/home/.nvm/versions/node/v16.20.2/bin/node',
      version: '16.20.2',
    });
    const volta = await resolveNode(await project({ '.node-version': '18.20.8' }), finder());
    expect(volta.path).toBe('/home/.volta/tools/image/node/18.20.8/bin/node');
  });

  it('explains a missing requested version and falls back to PATH without one', async () => {
    await expect(resolveNode(await project({ '.nvmrc': '14' }), finder())).rejects.toThrow(
      'Node 14',
    );
    expect((await resolveNode(await project({}), finder('/usr/bin'))).path).toBe('/usr/bin/node');
  });
});
