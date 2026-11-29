import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseArgs } from '../packages/cli/src/args';
import { firstStatementOffset } from '../packages/cli/src/init/entry-step';
import { reservedMetroPorts } from '../packages/cli/src/init/desktop-ports';
import { runInit } from '../packages/cli/src/init';
import type { InitContext } from '../packages/cli/src/init/context';
import { runCli } from '../packages/cli/src/main';
import { formatStep, formatSummary } from '../packages/cli/src/result';

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const step of cleanup.splice(0)) await step();
});

type Files = Record<string, string>;

async function app(files: Files): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-cli-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

const packageJson = (extra: Record<string, unknown> = {}): string =>
  JSON.stringify(
    {
      name: 'orders',
      dependencies: { 'react-native': '0.70.15', '@bkbdev/core': '0.1.0' },
      ...extra,
    },
    null,
    2,
  );

function context(root: string, changes: Partial<InitContext> = {}): InitContext {
  return {
    root,
    yes: true,
    dryRun: false,
    force: false,
    env: { BKB_DATA_DIR: join(root, 'no-desktop-data') },
    platform: 'darwin',
    home: root,
    confirm: () => Promise.resolve(true),
    install: () => Promise.resolve({ ok: true }),
    ...changes,
  };
}

const read = (root: string, file: string): Promise<string> => readFile(join(root, file), 'utf8');
const BABEL = `module.exports = {\n  presets: ['module:metro-react-native-babel-preset'],\n};\n`;
const INDEX = `/**\n * @format\n */\n\nimport {AppRegistry} from 'react-native';\nAppRegistry.registerComponent('a', () => App);\n`;

describe('bkb init in a React Native CLI project', () => {
  it('writes the config, edits babel.config.js and the entry, then changes nothing on a rerun', async () => {
    const root = await app({
      'package.json': packageJson(),
      'babel.config.js': BABEL,
      'index.js': INDEX,
      'android/app/build.gradle': 'applicationId "com.orders"',
    });
    const first = await runInit(context(root));
    expect(first.ok).toBe(true);
    expect(first.changedFiles).toEqual(
      expect.arrayContaining(['bkb.config.json', 'babel.config.js', 'index.js']),
    );
    expect(await read(root, 'index.js')).toBe(
      INDEX.replace(
        'import {AppRegistry}',
        "import '@bkbdev/core/register';\nimport {AppRegistry}",
      ),
    );
    expect(await read(root, 'babel.config.js')).toContain("plugins: ['@bkbdev/core/babel']");
    const config = JSON.parse(await read(root, 'bkb.config.json')) as Record<string, unknown>;
    expect(config).toMatchObject({
      version: 2,
      name: 'orders',
      android: { id: 'com.orders', variant: 'debug' },
    });
    expect(Object.keys(config).sort()).toEqual([
      '$schema',
      'android',
      'name',
      'projectId',
      'version',
    ]);
    const second = await runInit(context(root));
    expect(second.changedFiles).toEqual([]);
    expect(JSON.parse(await read(root, 'bkb.config.json'))).toEqual(config);
  });

  it('writes nothing in a dry run', async () => {
    const root = await app({
      'package.json': packageJson(),
      'babel.config.js': BABEL,
      'index.js': INDEX,
    });
    const result = await runInit(context(root, { dryRun: true }));
    expect(result.dryRun).toBe(true);
    expect(result.changedFiles).toEqual(
      expect.arrayContaining(['bkb.config.json', 'babel.config.js', 'index.js']),
    );
    expect(await read(root, 'index.js')).toBe(INDEX);
    expect(await read(root, 'babel.config.js')).toBe(BABEL);
    await expect(read(root, 'bkb.config.json')).rejects.toThrow();
  });
});

describe('bkb init and the config file', () => {
  it('keeps an existing file, fills missing fields and regenerates only with --force', async () => {
    const token = 'c'.repeat(64);
    const root = await app({
      'package.json': packageJson(),
      'babel.config.js': BABEL,
      'index.js': INDEX,
      'bkb.config.json': JSON.stringify({
        projectId: 'mine',
        token,
        app: { id: 'com.mine', name: 'Mine' },
      }),
    });
    await runInit(context(root));
    const filled = JSON.parse(await read(root, 'bkb.config.json')) as Record<string, unknown>;
    expect(filled).toMatchObject({
      version: 2,
      projectId: 'mine',
      name: 'Mine',
      android: { id: 'com.mine', variant: 'debug' },
      ios: { id: 'com.mine', configuration: 'Debug' },
    });
    // The token is BKB's: the file keeps none, nor a Metro port it did not ask for.
    expect(filled).not.toHaveProperty('token');
    expect(filled).not.toHaveProperty('metro');
    await runInit(context(root, { force: true }));
    const forced = JSON.parse(await read(root, 'bkb.config.json')) as Record<string, unknown>;
    expect(forced.projectId).not.toBe('mine');
    expect(forced).not.toHaveProperty('token');
  });

  it('reads the ports other desktop projects hold without writing their data', async () => {
    const other = await app({ 'bkb.config.json': JSON.stringify({ metro: { port: 8081 } }) });
    const data = await app({
      'projects.json': JSON.stringify([
        { root: other, metroEndpoints: ['http://127.0.0.1:8082'], metroPort: 8083 },
      ]),
    });
    const ports = await reservedMetroPorts('/elsewhere', { BKB_DATA_DIR: data }, 'darwin', '/home');
    expect([...ports].sort()).toEqual([8081, 8082, 8083]);
    expect(await read(other, 'bkb.config.json')).toBe(JSON.stringify({ metro: { port: 8081 } }));
  });

  it('rejects a folder without react-native and an invalid config file', async () => {
    const plain = await app({ 'package.json': JSON.stringify({ name: 'web', dependencies: {} }) });
    await expect(runInit(context(plain))).rejects.toThrow('react-native dependency');
    const broken = await app({ 'package.json': packageJson(), 'bkb.config.json': '{nope' });
    await expect(runInit(context(broken))).rejects.toThrow('not a JSON object');
  });
});

describe('the register import in the entry file', () => {
  const entryCases: Array<[string, string, string]> = [
    [
      'after a shebang, comments and use strict',
      `#!/usr/bin/env node\n'use strict';\n// c\nrequire('x');\n`,
      `#!/usr/bin/env node\n'use strict';\n// c\nrequire('@bkbdev/core/register');\nrequire('x');\n`,
    ],
    [
      'as require in a CommonJS file',
      `const a = require('a');\n`,
      `require('@bkbdev/core/register');\nconst a = require('a');\n`,
    ],
  ];
  it.each(entryCases)('goes first %s', async (_name, before, after) => {
    const root = await app({
      'package.json': packageJson(),
      'babel.config.js': BABEL,
      'index.js': before,
    });
    await runInit(context(root));
    expect(await read(root, 'index.js')).toBe(after);
  });

  it('warns when the import exists but is not first, and does not duplicate it', async () => {
    const late = `import 'a';\nimport '@bkbdev/core/register';\n`;
    const root = await app({
      'package.json': packageJson(),
      'babel.config.js': BABEL,
      'index.js': late,
    });
    const result = await runInit(context(root));
    expect(result.steps.find((step) => step.step === 'entry')?.status).toBe('warning');
    expect(await read(root, 'index.js')).toBe(late);
  });

  it('computes the first statement offset past pragmas', () => {
    expect(firstStatementOffset('/** @flow */\n\nimport a from "a";')).toBe(14);
    expect(firstStatementOffset('import a from "a";')).toBe(0);
  });

  it('follows the module the native projects name', async () => {
    const root = await app({
      'package.json': packageJson(),
      'babel.config.js': BABEL,
      'src/main.js': `import 'a';\n`,
      'android/app/src/main/java/com/orders/MainApplication.java':
        'protected String getJSMainModuleName() {\n return "src/main";\n }',
      'ios/Orders/AppDelegate.m':
        '[[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"src/main"];',
    });
    await runInit(context(root));
    expect(await read(root, 'src/main.js')).toBe(`import '@bkbdev/core/register';\nimport 'a';\n`);
  });

  it('prints instructions instead of guessing when Android and iOS disagree', async () => {
    const root = await app({
      'package.json': packageJson(),
      'babel.config.js': BABEL,
      'index.js': INDEX,
      'android/app/src/main/java/com/orders/MainApplication.java':
        'protected String getJSMainModuleName() { return "one"; }',
      'ios/Orders/AppDelegate.m': 'jsBundleURLForBundleRoot:@"two"',
    });
    const result = await runInit(context(root));
    const entry = result.steps.find((step) => step.step === 'entry');
    expect(entry?.status).toBe('manual');
    expect(await read(root, 'index.js')).toBe(INDEX);
  });
});

describe('a bare React Native app that lists the expo package', () => {
  const MAIN_APPLICATION = 'protected String getJSMainModuleName() { return "index"; }';
  const bare = (extra: Record<string, string> = {}): Promise<string> =>
    app({
      'package.json': packageJson({
        dependencies: { 'react-native': '0.79.7', expo: '53.0.24', '@bkbdev/core': '0.1.0' },
      }),
      'babel.config.js': BABEL,
      'index.js': INDEX,
      'ios/Orders/AppDelegate.m': 'jsBundleURLForBundleRoot:@"index"',
      'android/app/src/main/java/com/orders/MainApplication.java': MAIN_APPLICATION,
      ...extra,
    });

  it('starts from index.js and adds the import without a wrapper or a "main" edit', async () => {
    const root = await bare({
      'android/app/src/main/AndroidManifest.xml':
        '<application><activity-alias><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity-alias></application>',
    });
    await runInit(context(root));
    expect(await read(root, 'index.js')).toBe(
      INDEX.replace(
        'import {AppRegistry}',
        "import '@bkbdev/core/register';\nimport {AppRegistry}",
      ),
    );
    expect(JSON.parse(await read(root, 'package.json'))).not.toHaveProperty('main');
  });

  it('trusts the module the native projects name even when the launcher is a plain activity', async () => {
    const root = await bare({
      'android/app/src/main/AndroidManifest.xml':
        '<application><activity><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application>',
    });
    await runInit(context(root));
    expect(await read(root, 'index.js')).toContain("import '@bkbdev/core/register';");
  });

  it('does not take the Expo virtual entry for a module the app owns', async () => {
    const root = await bare({
      'android/app/src/main/java/com/orders/MainApplication.java':
        'protected String getJSMainModuleName() { return ".expo/.virtual-metro-entry"; }',
      'ios/Orders/AppDelegate.m': 'jsBundleURLForBundleRoot:@".expo/.virtual-metro-entry"',
    });
    const result = await runInit(context(root));
    expect(result.steps.find((item) => item.step === 'entry')?.status).not.toBe('failed');
  });
});

describe('Expo projects', () => {
  const expoPackage = (extra: Record<string, unknown> = {}): string =>
    packageJson({
      dependencies: { 'react-native': '0.88.1', expo: '58.0.26', '@bkbdev/core': '0.1.0' },
      ...extra,
    });

  it.each([
    ['a package main', { main: 'expo-router/entry' }, "import 'expo-router/entry';"],
    [
      'an AppEntry file under node_modules',
      { main: 'node_modules/expo/AppEntry.js' },
      "import './node_modules/expo/AppEntry.js';",
    ],
    ['no main at all', {}, "import 'expo/AppEntry';"],
  ])('creates an index.js wrapper for %s', async (_name, extra, original) => {
    const root = await app({ 'package.json': expoPackage(extra), 'babel.config.js': BABEL });
    const result = await runInit(context(root));
    expect(await read(root, 'index.js')).toBe(`import '@bkbdev/core/register';\n${original}\n`);
    expect((JSON.parse(await read(root, 'package.json')) as { main: string }).main).toBe(
      'index.js',
    );
    expect(result.changedFiles).toEqual(expect.arrayContaining(['index.js', 'package.json']));
    expect((await runInit(context(root))).changedFiles).toEqual([]);
  });

  it('keeps package.json formatting when it changes "main"', async () => {
    const text = expoPackage({ main: 'expo-router/entry' });
    const root = await app({ 'package.json': text, 'babel.config.js': BABEL });
    await runInit(context(root));
    expect(await read(root, 'package.json')).toBe(
      text.replace('"expo-router/entry"', '"index.js"'),
    );
  });

  it('asks before creating the wrapper and prints instructions on no', async () => {
    const root = await app({
      'package.json': expoPackage({ main: 'expo-router/entry' }),
      'babel.config.js': BABEL,
    });
    const confirm = vi.fn(() => Promise.resolve(false));
    const result = await runInit(context(root, { confirm }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(result.steps.find((step) => step.step === 'entry')?.status).toBe('manual');
    await expect(read(root, 'index.js')).rejects.toThrow();
  });

  it('stops when an index.js exists that is not the entry', async () => {
    const root = await app({
      'package.json': expoPackage({ main: 'expo-router/entry' }),
      'babel.config.js': BABEL,
      'index.js': 'console.log(1);\n',
    });
    const result = await runInit(context(root));
    expect(result.steps.find((step) => step.step === 'entry')?.status).toBe('manual');
    expect(await read(root, 'index.js')).toBe('console.log(1);\n');
  });

  it('creates babel.config.js only when babel-preset-expo resolves', async () => {
    const without = await app({
      'package.json': expoPackage({ main: 'index.js' }),
      'index.js': INDEX,
    });
    const manual = await runInit(context(without));
    expect(manual.steps.find((step) => step.step === 'babel')?.status).toBe('manual');
    await expect(read(without, 'babel.config.js')).rejects.toThrow();
    const root = await app({
      'package.json': expoPackage({ main: 'index.js' }),
      'index.js': INDEX,
      'node_modules/babel-preset-expo/package.json':
        '{"name":"babel-preset-expo","main":"index.js"}',
      'node_modules/babel-preset-expo/index.js': 'module.exports = () => ({});',
    });
    await runInit(context(root));
    expect(await read(root, 'babel.config.js')).toContain("presets: ['babel-preset-expo']");
    expect(await read(root, 'babel.config.js')).toContain("plugins: ['@bkbdev/core/babel']");
  });
});

describe('the install step', () => {
  it('prints the command for the detected package manager when the answer is no', async () => {
    const root = await app({
      'package.json': packageJson({ dependencies: { 'react-native': '0.70.15' } }),
      'pnpm-lock.yaml': '',
      'babel.config.js': BABEL,
      'index.js': INDEX,
    });
    const install = vi.fn(() => Promise.resolve({ ok: true }));
    const result = await runInit(context(root, { confirm: () => Promise.resolve(false), install }));
    const step = result.steps.find((item) => item.step === 'install');
    expect(step?.instructions).toEqual(['Run: pnpm add -D @bkbdev/core']);
    expect(install).not.toHaveBeenCalled();
  });

  it('runs it after a yes and reports a failure plainly', async () => {
    const root = await app({
      'package.json': packageJson({ dependencies: { 'react-native': '0.70.15' } }),
      'babel.config.js': BABEL,
      'index.js': INDEX,
    });
    const failing = await runInit(
      context(root, { install: () => Promise.resolve({ ok: false, detail: 'exit code 1' }) }),
    );
    const step = failing.steps.find((item) => item.step === 'install');
    expect(step?.status).toBe('failed');
    expect(failing.ok).toBe(false);
  });

  it('detects the package manager from a lockfile in a parent folder', async () => {
    const parent = await app({ 'yarn.lock': '' });
    const root = join(parent, 'apps/mobile');
    await mkdir(root, { recursive: true });
    await writeFile(
      join(root, 'package.json'),
      packageJson({ dependencies: { 'react-native': '0.70.15' } }),
    );
    await writeFile(join(root, 'babel.config.js'), BABEL);
    await writeFile(join(root, 'index.js'), INDEX);
    const result = await runInit(context(root, { confirm: () => Promise.resolve(false) }));
    expect(result.steps[0]?.instructions).toEqual(['Run: yarn add -D @bkbdev/core']);
    await symlink(root, join(parent, 'link')).catch(() => undefined);
  });
});

describe('the command line', () => {
  it('parses flags and an optional folder', () => {
    expect(parseArgs(['init', 'app', '--yes', '--dry-run', '--json', '--force'])).toMatchObject({
      command: 'init',
      directory: 'app',
      yes: true,
      dryRun: true,
      json: true,
      force: true,
    });
    expect(parseArgs(['init', '--nope']).unknown).toEqual(['--nope']);
  });

  it('prints one JSON object with --json and never asks a question', async () => {
    const root = await app({
      'package.json': packageJson({ dependencies: { 'react-native': '0.70.15' } }),
      'babel.config.js': BABEL,
      'index.js': INDEX,
    });
    const out: string[] = [];
    const code = await runCli(['init', root, '--json', '--dry-run'], {
      cwd: root,
      env: { BKB_DATA_DIR: join(root, 'none') },
      platform: 'darwin',
      version: '0.1.0',
      stdout: (text) => out.push(text),
      stderr: () => undefined,
    });
    expect(code).toBe(0);
    const result = JSON.parse(out.join('')) as { command: string; steps: Array<{ step: string }> };
    expect(result.command).toBe('init');
    expect(result.steps.map((step) => step.step)).toEqual(
      expect.arrayContaining(['install', 'config', 'babel', 'entry']),
    );
  });

  it('reports a bad folder as JSON with exit code 1, and an unknown command with 2', async () => {
    const out: string[] = [];
    const environment = {
      cwd: tmpdir(),
      env: {},
      platform: 'darwin' as const,
      version: '0.1.0',
      stdout: (text: string) => out.push(text),
      stderr: () => undefined,
    };
    expect(await runCli(['init', '/definitely/not/here', '--json'], environment)).toBe(1);
    expect((JSON.parse(out.join('')) as { ok: boolean }).ok).toBe(false);
    expect(await runCli(['deploy'], environment)).toBe(2);
  });
});

describe('the interactive report', () => {
  it('streams the project and each step in order while it runs', async () => {
    const root = await app({
      'package.json': packageJson({ dependencies: { 'react-native': '0.70.15' } }),
      'babel.config.js': BABEL,
      'index.js': INDEX,
    });
    const events: string[] = [];
    await runInit(
      context(root, {
        dryRun: true,
        progress: (event) =>
          events.push(event.kind === 'project' ? 'project' : `step:${event.step.step}`),
      }),
    );
    expect(events[0]).toBe('project');
    expect(events.slice(1)).toEqual(
      expect.arrayContaining(['step:install', 'step:babel', 'step:entry']),
    );
    expect(events.indexOf('step:babel')).toBeLessThan(events.indexOf('step:entry'));
  });

  it('numbers the manual steps and adds colour only when asked', () => {
    const manual = {
      step: 'entry',
      status: 'manual' as const,
      message: 'The entry was not changed.',
      instructions: ['1. Create index.js', '2. Set "main"'],
    };
    expect(formatStep(manual, false)).toBe(
      '! entry     The entry was not changed.\n    1. Create index.js\n    2. Set "main"',
    );
    expect(formatStep(manual, true)).toContain('\u001b[');
  });

  it('closes with what is left to do, or says the setup is complete', () => {
    const result = {
      ok: true,
      command: 'init' as const,
      root: '/app',
      dryRun: false,
      steps: [{ step: 'entry', status: 'manual' as const, message: 'm' }],
      changedFiles: ['babel.config.js'],
      restart: 'Restart Metro.',
    };
    expect(formatSummary(result, false)).toContain('1 to do yourself: entry (see above).');
    expect(formatSummary({ ...result, steps: [] }, false)).toContain('Setup is complete.');
    expect(formatSummary({ ...result, steps: [], dryRun: true }, false)).toContain(
      'Dry run finished. Nothing was written.',
    );
  });
});
