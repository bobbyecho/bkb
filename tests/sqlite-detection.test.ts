import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { DetectedLibrary } from '../packages/sdk/src/register';
import plugin from '../packages/plugins/sqlite/src/index';
import { sqliteState } from '../packages/plugins/sqlite/src/hub';
import { startSqlite } from '../packages/plugins/sqlite/src/start';
import { methodOf, recordEvents, resetSqlite } from './sqlite-harness';
import { createExpoSqlite } from './sqlite-lookalikes/expo-sqlite.js';
import { createCore } from './sqlite-lookalikes/sqlite-storage.js';

interface Found {
  package: string;
  version: string;
  entry: string | null;
}
const { pluginLibraries } = createRequire(import.meta.url)('../packages/sdk/packages.cjs') as {
  pluginLibraries: (root: string, plugins: string[]) => Found[];
};

let root = '';
beforeEach(async () => {
  resetSqlite();
  root = await realpath(await mkdtemp(join(tmpdir(), 'bkb-sqlite-')));
});
afterEach(() => rm(root, { recursive: true, force: true }));

// Writes a package under node_modules, or in a pnpm store folder linked into node_modules.
async function addPackage(name: string, files: Record<string, string>, pnpm = false) {
  const folder = pnpm
    ? join(root, 'node_modules/.pnpm', name.replace('/', '+') + '@0.0.0/node_modules', name)
    : join(root, 'node_modules', name);
  for (const [file, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, file)), { recursive: true });
    await writeFile(join(folder, file), text);
  }
  if (!pnpm) return;
  const link = join(root, 'node_modules', name);
  await mkdir(dirname(link), { recursive: true });
  await symlink(relative(dirname(link), folder), link, 'dir');
}

async function addPlugin(pnpm = false) {
  const manifest = await readFile('packages/plugins/sqlite/package.json', 'utf8');
  await addPackage('@bkbdev/plugin-sqlite', { 'package.json': manifest }, pnpm);
}

const manifest = (name: string, version: string, extra: object = {}) =>
  JSON.stringify({ name, version, main: 'index.js', ...extra });

it('finds the installed libraries the plugin declares, with the file to load and the version', async () => {
  await addPlugin(true);
  await addPackage('expo-sqlite', {
    'package.json': manifest('expo-sqlite', '58.0.18', { main: 'build/index.js' }),
    'build/index.js': '',
  });
  await addPackage(
    'react-native-sqlite-storage',
    {
      'package.json': manifest('react-native-sqlite-storage', '6.0.1', { main: 'sqlite.js' }),
      'sqlite.js': '',
      'lib/sqlite.core.js': '',
    },
    true,
  );
  await addPackage('@op-engineering/op-sqlite', {
    'package.json': manifest('@op-engineering/op-sqlite', '19.0.7', {
      'react-native': 'src/index',
    }),
    'src/index.ts': '',
  });
  const found = pluginLibraries(root, ['@bkbdev/plugin-sqlite']);
  expect(found).toEqual([
    {
      package: 'expo-sqlite',
      version: '58.0.18',
      entry: join(root, 'node_modules/expo-sqlite/build/index.js'),
    },
    { package: '@op-engineering/op-sqlite', version: '19.0.7', entry: null },
    {
      package: 'react-native-sqlite-storage',
      version: '6.0.1',
      entry: join(
        root,
        'node_modules/.pnpm/react-native-sqlite-storage@0.0.0/node_modules/react-native-sqlite-storage/lib/sqlite.core.js',
      ),
    },
  ]);
});

it('finds nothing for a library that is not installed, and rejects a malformed declaration', async () => {
  await addPlugin();
  expect(pluginLibraries(root, ['@bkbdev/plugin-sqlite'])).toEqual([]);
  await addPackage('react-native-sqlite-storage', {
    'package.json': manifest('react-native-sqlite-storage', '6.0.1'),
    'index.js': '',
  });
  // Installed without the file the plugin loads: not usable, so not reported.
  expect(pluginLibraries(root, ['@bkbdev/plugin-sqlite'])).toEqual([]);
  await addPackage('@bkbdev/plugin-broken', {
    'package.json': manifest('@bkbdev/plugin-broken', '1.0.0', {
      bkb: { sqlite: ['expo-sqlite'] },
    }),
  });
  expect(() => pluginLibraries(root, ['@bkbdev/plugin-broken'])).toThrow(/bkb\.sqlite/);
});

function library(name: string, version: string, load: () => unknown): DetectedLibrary {
  return { package: name, version, load };
}

it('installs the adapter of each found library and reports them in the snapshot', () => {
  const expo = createExpoSqlite();
  const storage = createCore();
  const runAsync = methodOf(expo.SQLiteDatabase.prototype, 'runAsync');
  const addStatement = methodOf(storage.SQLitePluginTransaction.prototype, 'addStatement');
  const { events } = recordEvents();
  startSqlite([
    library('expo-sqlite', '58.0.18', () => expo),
    library('@op-engineering/op-sqlite', '19.0.7', () => null),
    library('react-native-sqlite-storage', '4.1.0', () => storage),
  ]);
  expect(events).toEqual([
    {
      kind: 'snapshot',
      timestamp: expect.any(Number) as unknown,
      libraries: [
        { package: 'expo-sqlite', version: '58.0.18', adapter: true },
        { package: '@op-engineering/op-sqlite', version: '19.0.7', adapter: true },
        { package: 'react-native-sqlite-storage', version: '4.1.0', adapter: false },
      ],
      connections: [],
    },
  ]);
  expect(methodOf(expo.SQLiteDatabase.prototype, 'runAsync')).not.toBe(runAsync);
  expect(methodOf(storage.SQLitePluginTransaction.prototype, 'addStatement')).toBe(addStatement);
  expect(sqliteState().opSqliteTracker).not.toBeNull();
});

it('installs nothing when no library is found, and survives a library that fails to load', () => {
  const expo = createExpoSqlite();
  const runAsync = methodOf(expo.SQLiteDatabase.prototype, 'runAsync');
  const { events } = recordEvents();
  startSqlite([
    library('expo-sqlite', '58.0.18', () => {
      throw new Error('Cannot find native module ExpoSQLite');
    }),
  ]);
  expect(events[0]).toMatchObject({ libraries: [{ package: 'expo-sqlite', adapter: false }] });
  expect(methodOf(expo.SQLiteDatabase.prototype, 'runAsync')).toBe(runAsync);
  resetSqlite();
  const provided = plugin.extend?.({ config: {} as never, native: {} as never, libraries: [] });
  expect(provided?.pluginProviders?.[0]).toMatchObject({ capability: 'sqlite' });
  expect(sqliteState().libraries).toEqual([]);
  expect(sqliteState().opSqliteTracker).toBeNull();
  expect(methodOf(expo.SQLiteDatabase.prototype, 'runAsync')).toBe(runAsync);
});
