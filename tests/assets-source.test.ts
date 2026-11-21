import { expect, it } from 'vitest';
import { mkdir, writeFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { openAssetSource } from '../apps/desktop/src/main/assets-source';
import type { AssetRow } from '../packages/protocol/src/assets-workbench';
import { defaultNavigationPreferences } from '../packages/protocol/src/navigation';
import { sha256 } from '../packages/agent/src/assets/files';
import { artifactHarness } from './assets-harness';

it('opens unchanged module source with the configured editor and rejects stale source hashes', async () => {
  const fixture = await artifactHarness();
  const commands: { executable: string; args: string[] }[] = [];
  const run = (executable: string, args: string[]): Promise<void> => {
    commands.push({ executable, args });
    return Promise.resolve();
  };
  try {
    const row: AssetRow = {
      id: 'source',
      category: 'module',
      name: 'module.js',
      bytes: 1,
      packageName: '',
      source: {
        file: join(fixture.root, 'module.js'),
        line: 1,
        column: 1,
        sha256: sha256(fixture.bundle),
      },
    };
    await openAssetSource(fixture.root, row, defaultNavigationPreferences(false).editor, run);
    expect(commands[0]).toMatchObject({
      executable: 'code',
      args: ['--goto', join(fixture.root, 'module.js') + ':1:1'],
    });
    await writeFile(join(fixture.root, 'module.js'), 'changed();');
    await expect(
      openAssetSource(fixture.root, row, defaultNavigationPreferences(false).editor, run),
    ).rejects.toThrow('changed');
    expect(commands).toHaveLength(1);
  } finally {
    await fixture.cleanup();
  }
});

it('allows a declared monorepo source root while rejecting a symlink outside it', async () => {
  const fixture = await artifactHarness();
  try {
    await mkdir(join(fixture.root, 'apps/mobile'), { recursive: true });
    await mkdir(join(fixture.root, 'shared'));
    await writeFile(join(fixture.root, 'pnpm-workspace.yaml'), 'packages: [apps/*, shared]\n');
    await writeFile(join(fixture.root, 'shared/component.js'), 'export const value = 1;\n');
    const row: AssetRow = {
      id: 'shared',
      category: 'module',
      name: '../../shared/component.js',
      bytes: 1,
      packageName: '',
      source: { file: join(fixture.root, 'shared/component.js'), line: 1, column: 1 },
    };
    let opened = '';
    await openAssetSource(
      join(fixture.root, 'apps/mobile'),
      row,
      defaultNavigationPreferences(false).editor,
      (_command, args) => {
        opened = args.join(' ');
        return Promise.resolve();
      },
    );
    expect(opened).toContain('shared/component.js:1:1');
    await symlink('/etc/passwd', join(fixture.root, 'shared/escape'));
    await expect(
      openAssetSource(
        join(fixture.root, 'apps/mobile'),
        { ...row, source: { file: join(fixture.root, 'shared/escape'), line: 1, column: 1 } },
        defaultNavigationPreferences(false).editor,
        async () => {},
      ),
    ).rejects.toThrow('outside');
  } finally {
    await fixture.cleanup();
  }
});
