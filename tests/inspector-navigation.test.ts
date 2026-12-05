import { pathToFileURL } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { mkdtemp, realpath, writeFile, mkdir, rm, rename, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { InspectorNavigation } from '../apps/desktop/src/main/inspector-navigation';
import { defaultNavigationPreferences } from '../packages/protocol/src';
import type { InspectorSelection, InspectorNavigationState } from '../packages/protocol/src';
import { fixtureProject } from './project-harness';
import { SessionStore } from '../packages/agent/src/store';
const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});
function available(result: InspectorNavigationState): string {
  if (result.status !== 'available') throw new Error(result.reason);
  return result.id;
}
async function setup() {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-inspector-editor-')));
  cleanup.push(() => rm(directory, { recursive: true, force: true }));
  const root = join(directory, 'app');
  await mkdir(root);
  const file = join(root, 'Source (copy).tsx');
  await writeFile(file, 'first\nsecond line\n');
  const project = { ...fixtureProject(), root };
  const store = new SessionStore();
  store.projects.set(project.workspaceId, project);
  const selection: InspectorSelection = {
    hierarchy: [{ name: 'Target' }],
    selectedIndex: 0,
    props: {},
    frame: { left: 0, top: 0, width: 1, height: 1 },
    source: { file, line: 2, column: 3 },
  };
  const commands: Array<{ command: string; args: string[] }> = [];
  const editor = defaultNavigationPreferences(true).editor;
  const navigation = new InspectorNavigation(
    (workspaceId) => {
      expect(workspaceId).toBe(project.workspaceId);
      return Promise.resolve(editor);
    },
    (command, args) => {
      commands.push({ command, args });
      return Promise.resolve();
    },
  );
  const point = { id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', x: 0.5, y: 0.5 };
  const remember = () => navigation.remember(store.snapshot(), project, point, selection);
  return {
    directory,
    root,
    file,
    project,
    store,
    selection,
    commands,
    editor,
    navigation,
    remember,
  };
}
it('opens canonical source through the current project editor and rejects changed contents or retired handles', async () => {
  const test = await setup();
  test.selection.source = { file: pathToFileURL(test.file).href, line: 2, column: 3 };
  const id = available(await test.remember());
  test.editor.kind = 'cursor';
  await test.navigation.open(
    id,
    () => Promise.resolve(test.selection),
    () => Promise.resolve(),
  );
  expect(test.commands).toEqual([{ command: 'cursor', args: ['--goto', test.file + ':2:3'] }]);
  await writeFile(test.file, 'first\nchanged line\n');
  await expect(
    test.navigation.open(
      id,
      () => Promise.resolve(test.selection),
      () => Promise.resolve(),
    ),
  ).rejects.toThrow('Source changed');
  test.navigation.clear();
  await expect(
    test.navigation.open(
      id,
      () => Promise.resolve(test.selection),
      () => Promise.resolve(),
    ),
  ).rejects.toThrow('Select the current');
  expect(test.commands).toHaveLength(1);
});
it('does not open a component whose source or hierarchy changed during reinspection', async () => {
  const test = await setup();
  const id = available(await test.remember());
  await expect(
    test.navigation.open(
      id,
      () =>
        Promise.resolve({
          ...test.selection,
          selectedIndex: 0,
          hierarchy: [{ name: 'Replacement' }],
        }),
      () => Promise.resolve(),
    ),
  ).rejects.toThrow('component or source changed');
  expect(test.commands).toHaveLength(0);
});
it('rejects a source-root symlink replacement even when the replacement file has identical contents', async () => {
  const test = await setup();
  const id = available(await test.remember());
  const original = join(test.directory, 'original');
  await rename(test.root, original);
  await symlink(original, test.root);
  await expect(
    test.navigation.open(
      id,
      () => Promise.resolve(test.selection),
      () => Promise.resolve(),
    ),
  ).rejects.toThrow('Source root changed');
  expect(test.commands).toHaveLength(0);
});
it('keeps missing metadata and registered sibling workspaces unavailable for source opening', async () => {
  const test = await setup();
  await writeFile(join(test.directory, 'package.json'), JSON.stringify({ workspaces: ['*'] }));
  const sibling = join(test.directory, 'library');
  await mkdir(sibling);
  const file = join(sibling, 'Shared.tsx');
  await writeFile(file, 'shared source\n');
  test.selection.source = { file, line: 1, column: 1 };
  expect((await test.remember()).status).toBe('available');
  test.store.projects.set('other', { ...fixtureProject('other'), root: sibling });
  expect((await test.remember()).status).toBe('unavailable');
  delete test.selection.source;
  expect((await test.remember()).status).toBe('unavailable');
});
