import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openSourceInEditor, resolveProjectSource } from '../apps/desktop/src/main/source-editor';
import { defaultNavigationPreferences } from '../packages/protocol/src/navigation';

const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

async function project() {
  const directory = await mkdtemp(join(tmpdir(), 'bkb-editor-'));
  directories.push(directory);
  const root = join(directory, 'project');
  await mkdir(root);
  const filename = 'source $(touch unexpected) {line}.tsx';
  await writeFile(join(root, filename), 'first line\r\n<Text />\r\n');
  return { root, directory, filename };
}

it('passes filenames with spaces and shell syntax as one literal editor argument', async () => {
  const { root, filename } = await project();
  const runner = vi.fn().mockResolvedValue(undefined);
  const source = await openSourceInEditor(
    root,
    { file: filename, line: 2, column: 3 },
    defaultNavigationPreferences(true).editor,
    runner,
  );
  expect(runner).toHaveBeenCalledExactlyOnceWith('code', ['--goto', source.file + ':2:3']);
  expect(source.file).toContain('{line}');
});

it('rejects outside files, sibling prefixes, and symlink escapes before executing anything', async () => {
  const { root, directory } = await project();
  const sibling = join(directory, 'project-other');
  await mkdir(sibling);
  await writeFile(join(sibling, 'outside.ts'), 'outside');
  await symlink(sibling, join(root, 'escape'));
  const runner = vi.fn();
  for (const file of [
    '../project-other/outside.ts',
    'escape/outside.ts',
    join(sibling, 'outside.ts'),
  ])
    await expect(
      openSourceInEditor(
        root,
        { file, line: 1, column: 1 },
        defaultNavigationPreferences(true).editor,
        runner,
      ),
    ).rejects.toThrow('outside');
  expect(runner).not.toHaveBeenCalled();
});

it('rejects missing files, invalid coordinates, binary files, and stale locations', async () => {
  const { root, filename } = await project();
  await writeFile(join(root, 'binary.ts'), '\0');
  for (const input of [
    { file: filename, line: 0, column: 1 },
    { file: filename, line: 1.5, column: 1 },
    { file: filename, line: 100, column: 1 },
    { file: filename, line: 2, column: 100 },
    { file: 'binary.ts', line: 1, column: 1 },
    { file: 'missing.ts', line: 1, column: 1 },
    { file: '.', line: 1, column: 1 },
  ])
    await expect(resolveProjectSource(root, input)).rejects.toThrow();
});

it('executes a custom CLI without a shell and reports command failure', async () => {
  const { root, directory, filename } = await project();
  const recorder = join(directory, 'record.cjs');
  const output = join(directory, 'arguments.json');
  await writeFile(
    recorder,
    'require("node:fs").writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)));',
  );
  const preferences = {
    kind: 'custom',
    executable: process.execPath,
    arguments: [recorder, output, '{file}', '{line}', '{column}'],
  };
  const source = await openSourceInEditor(
    root,
    { file: filename, line: 2, column: 3 },
    preferences,
  );
  expect(JSON.parse(await readFile(output, 'utf8'))).toEqual([source.file, '2', '3']);
  await expect(
    openSourceInEditor(root, source, {
      ...preferences,
      executable: join(directory, 'missing-editor'),
    }),
  ).rejects.toThrow('editor command failed');
});
