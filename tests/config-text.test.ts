import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readConfigText, writeConfigText } from '../packages/agent/src/config-text';
import type { Project } from '../packages/protocol/src/models';

async function project(content?: string): Promise<Project> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-config-text-'));
  if (content !== undefined) await writeFile(join(root, 'bkb.config.json'), content);
  return {
    id: 'p',
    workspaceId: 'w',
    name: 'n',
    root,
    framework: 'react-native',
    reactNativeVersion: '0.76.0',
    token: 't',
    metroEndpoints: [],
  };
}

const valid = JSON.stringify({ projectId: 'p', name: 'n', android: { id: 'a.b.c' } }, null, 2);
const read = (target: Project): Promise<string> =>
  readFile(join(target.root, 'bkb.config.json'), 'utf8');

describe('the text of bkb.config.json in the editor', () => {
  it('reads the file as it is, and nothing for a project without one', async () => {
    expect(await readConfigText(await project(valid))).toBe(valid);
    expect(await readConfigText(await project())).toBe('');
  });

  it('writes valid text as typed, ending in a newline', async () => {
    const target = await project('{}');
    await writeConfigText(target, valid);
    expect(await read(target)).toBe(`${valid}\n`);
  });

  it('refuses text that is not JSON, not an object, or breaks the schema, and leaves the file', async () => {
    const target = await project(valid);
    await expect(writeConfigText(target, '{ "name": ')).rejects.toThrow(/invalid/);
    await expect(writeConfigText(target, '[1]')).rejects.toThrow(/JSON object/);
    await expect(
      writeConfigText(target, JSON.stringify({ projectId: 'p', name: 'n', android: { id: 'x' } })),
    ).rejects.toThrow(/android\.id/);
    expect(await read(target)).toBe(valid);
  });
});
