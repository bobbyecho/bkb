import { afterEach, expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NavigationSettingsStore } from '../apps/desktop/src/main/navigation-settings';
import {
  defaultNavigationPreferences,
  navigationPreferencesSchema,
  refreshKeyboardShortcutSchema,
  matchesSourceShortcut,
  sourceShortcutSchema,
} from '../packages/protocol/src/navigation';

const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

async function temporaryStore() {
  const directory = await mkdtemp(join(tmpdir(), 'bkb-settings-'));
  directories.push(directory);
  return { directory, store: new NavigationSettingsStore(directory, true) };
}

it('defaults to a modified left click and a platform keyboard alternative', () => {
  const mac = defaultNavigationPreferences(true);
  expect(mac.sourceShortcut).toMatchObject({
    kind: 'mouse',
    button: 0,
    meta: true,
    control: false,
  });
  expect(defaultNavigationPreferences(false).sourceShortcut).toMatchObject({
    button: 0,
    meta: false,
    control: true,
  });
  expect(mac.editor.kind).toBe('vscode');
  expect(mac.keyboardShortcut).toMatchObject({ meta: true, control: false });
  expect(defaultNavigationPreferences(false).keyboardShortcut).toMatchObject({
    meta: false,
    control: true,
  });
});

it('matches exact input kinds and modifiers rather than intercepting unrelated input', () => {
  const defaults = defaultNavigationPreferences(true);
  const middle = {
    kind: 'mouse' as const,
    button: 0,
    altKey: false,
    ctrlKey: false,
    metaKey: true,
    shiftKey: false,
  };
  expect(matchesSourceShortcut(defaults.sourceShortcut, middle)).toBe(true);
  expect(matchesSourceShortcut(defaults.sourceShortcut, { ...middle, metaKey: false })).toBe(false);
  expect(matchesSourceShortcut(defaults.sourceShortcut, { ...middle, altKey: true })).toBe(false);
  expect(
    matchesSourceShortcut(defaults.sourceShortcut, { ...middle, kind: 'keyboard', code: 'Enter' }),
  ).toBe(false);
  expect(
    matchesSourceShortcut(defaults.keyboardShortcut, {
      ...middle,
      kind: 'keyboard',
      code: 'Enter',
      metaKey: true,
      shiftKey: true,
    }),
  ).toBe(true);
});

it('rejects bare typing, plain left-click and app quit/reload combinations', () => {
  const base = { alt: false, control: false, meta: false, shift: false };
  for (const shortcut of [
    { kind: 'mouse', button: 0, ...base },
    { kind: 'keyboard', code: 'KeyA', ...base },
    { kind: 'keyboard', code: 'KeyQ', ...base, meta: true },
    { kind: 'keyboard', code: 'KeyR', ...base, control: true },
  ]) {
    expect(sourceShortcutSchema.safeParse(shortcut).success).toBe(false);
  }
});

it('keeps Cmd+Shift+R and Cmd+P for the shell instead of the refresh shortcut', () => {
  const base = { kind: 'keyboard', alt: false, control: false, meta: true, shift: false };
  for (const shortcut of [
    { ...base, code: 'KeyR', shift: true },
    { ...base, code: 'KeyP' },
  ]) {
    expect(refreshKeyboardShortcutSchema.safeParse(shortcut).success).toBe(false);
  }
  expect(refreshKeyboardShortcutSchema.safeParse({ ...base, code: 'KeyR' }).success).toBe(true);
});

it('persists ordered changes across store instances with private atomic files', async () => {
  const { directory, store } = await temporaryStore();
  const defaults = (await store.read()).preferences;
  const cursor = { ...defaults, editor: { ...defaults.editor, kind: 'cursor' as const } };
  const windsurf = { ...defaults, editor: { ...defaults.editor, kind: 'windsurf' as const } };
  await Promise.all([store.save(cursor), store.save(windsurf)]);
  const reopened = new NavigationSettingsStore(directory, true);
  expect((await reopened.read()).preferences.editor.kind).toBe('windsurf');
  expect(await readdir(directory)).toEqual(['navigation-settings.json']);
  if (process.platform !== 'win32')
    expect((await stat(join(directory, 'navigation-settings.json'))).mode & 0o777).toBe(0o600);
});

it('rejects invalid editor configuration without overwriting a saved preference', async () => {
  const { directory, store } = await temporaryStore();
  const defaults = (await store.read()).preferences;
  await store.save(defaults);
  const filename = join(directory, 'navigation-settings.json');
  const previous = await readFile(filename, 'utf8');
  expect(() =>
    store.save({ ...defaults, editor: { kind: 'custom', executable: '', arguments: ['{file}'] } }),
  ).toThrow();
  expect(
    navigationPreferencesSchema.safeParse({
      ...defaults,
      editor: { kind: 'custom', executable: '/editor', arguments: ['--open'] },
    }).success,
  ).toBe(false);
  expect(await readFile(filename, 'utf8')).toBe(previous);
});

it('surfaces corrupt settings without silently replacing them', async () => {
  const { directory, store } = await temporaryStore();
  await writeFile(join(directory, 'navigation-settings.json'), '{invalid');
  await expect(store.read()).rejects.toThrow('Could not read source navigation settings');
  expect(await readFile(join(directory, 'navigation-settings.json'), 'utf8')).toBe('{invalid');
});

it('preserves project overrides across global saves and inherits the latest default after removal', async () => {
  const { store } = await temporaryStore();
  const defaults = (await store.read()).preferences;
  const cursor = { ...defaults.editor, kind: 'cursor' as const };
  await Promise.all([
    store.saveProjectEditor('left', cursor),
    store.save({ ...defaults, editor: { ...defaults.editor, kind: 'windsurf' } }),
  ]);
  expect((await store.editorFor('left')).kind).toBe('cursor');
  expect((await store.editorFor('right')).kind).toBe('windsurf');
  await store.saveProjectEditor('left', null);
  expect((await store.editorFor('left')).kind).toBe('windsurf');
});
