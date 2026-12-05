import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runInit } from '../packages/cli/src/init';
import type { InitContext } from '../packages/cli/src/init/context';
import { agpTooOld, gradleStep, scriptPath } from '../packages/cli/src/init/gradle-step';
import { readProjectInfo } from '../packages/cli/src/init/project';

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const step of cleanup.splice(0)) await step();
});

const LINE = 'apply from: "../../node_modules/@bkbdev/core/android/bkb-instrument.gradle"';
const APP_GRADLE = 'android/app/build.gradle';
const BABEL = `module.exports = {\n  presets: ['module:metro-react-native-babel-preset'],\n};\n`;

async function project(files: Record<string, string>, dependencies = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-gradle-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  const all = {
    'package.json': JSON.stringify({
      name: 'orders',
      dependencies: { 'react-native': '0.70.15', '@bkbdev/core': '0.1.0', ...dependencies },
    }),
    ...files,
  };
  for (const [path, content] of Object.entries(all)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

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

const step = async (root: string, changes: Partial<InitContext> = {}) =>
  gradleStep(context(root, changes), await readProjectInfo(root));
const read = (root: string, file: string) => readFile(join(root, file), 'utf8');

describe('the Gradle line bkb init adds to a React Native CLI app', () => {
  it('appends one apply line, keeps the file otherwise and changes nothing on a rerun', async () => {
    const root = await project({ [APP_GRADLE]: 'android {\n}\n' });
    const first = await step(root);
    expect(first).toMatchObject({ step: 'gradle', status: 'done', files: [APP_GRADLE] });
    expect(first.message).toContain('delete the line');
    expect(await read(root, APP_GRADLE)).toBe(`android {\n}\n${LINE}\n`);
    expect(await step(root)).toMatchObject({ status: 'unchanged' });
    expect(await read(root, APP_GRADLE)).toBe(`android {\n}\n${LINE}\n`);
  });

  it('starts a new line when the file does not end with one, and deleting the line undoes it', async () => {
    const original = 'android {\n}';
    const root = await project({ [APP_GRADLE]: original });
    await step(root);
    expect(await read(root, APP_GRADLE)).toBe(`android {\n}\n${LINE}\n`);
    const undone = (await read(root, APP_GRADLE)).replace(`${LINE}\n`, '');
    expect(undone).toBe(`${original}\n`);
  });

  it('writes nothing in a dry run and says it would', async () => {
    const root = await project({ [APP_GRADLE]: 'android {\n}\n' });
    const result = await step(root, { dryRun: true });
    expect(result).toMatchObject({ status: 'planned', files: [APP_GRADLE] });
    expect(result.message).toContain('Would add');
    expect(await read(root, APP_GRADLE)).toBe('android {\n}\n');
  });

  it('leaves an Expo project alone: it uses expo-module.config.json', async () => {
    const root = await project(
      { [APP_GRADLE]: 'android {\n}\n', 'app.json': '{"expo":{"name":"x"}}' },
      { expo: '58.0.26', 'react-native': '0.88.1' },
    );
    const result = await step(root);
    expect(result.status).toBe('unchanged');
    expect(result.message).toContain('Expo');
    expect(await read(root, APP_GRADLE)).toBe('android {\n}\n');
  });
});

describe('the Gradle line when there is nothing to add', () => {
  it('skips a project without an Android folder and prints the line for a Kotlin build file', async () => {
    const none = await project({});
    expect(await step(none)).toMatchObject({ status: 'unchanged' });
    const kotlin = await project({ 'android/app/build.gradle.kts': 'android {}\n' });
    const manual = await step(kotlin);
    expect(manual.status).toBe('manual');
    expect(manual.instructions?.join('\n')).toContain(
      'apply(from = "../../node_modules/@bkbdev/core/android/bkb-instrument.gradle")',
    );
    expect(await read(kotlin, 'android/app/build.gradle.kts')).toBe('android {}\n');
  });

  it('does not add it when the pinned Android Gradle Plugin is older than 7.2', async () => {
    const old = `buildscript { dependencies { classpath("com.android.tools.build:gradle:3.5.2") } }`;
    const root = await project({ [APP_GRADLE]: 'android {\n}\n', 'android/build.gradle': old });
    const result = await step(root);
    expect(result).toMatchObject({ status: 'unchanged' });
    expect(result.message).toContain('older than 7.2');
    expect(await read(root, APP_GRADLE)).toBe('android {\n}\n');
  });

  it('judges the pinned plugin version', () => {
    const pin = (version: string) => `classpath("com.android.tools.build:gradle:${version}")`;
    expect([agpTooOld(pin('7.1.3')), agpTooOld(pin('4.2.2'))]).toEqual([true, true]);
    expect([agpTooOld(pin('7.2.0')), agpTooOld(pin('8.1.1')), agpTooOld(pin('9.0.0'))]).toEqual([
      false,
      false,
      false,
    ]);
    expect(agpTooOld('classpath("com.android.tools.build:gradle")')).toBe(false);
  });

  it('points at the hoisted package in a monorepo', async () => {
    const root = await project({
      'apps/mobile/package.json': JSON.stringify({
        name: 'mobile',
        dependencies: { 'react-native': '0.70.15', '@bkbdev/core': '0.1.0' },
      }),
      'apps/mobile/android/app/build.gradle': 'android {\n}\n',
      'node_modules/@bkbdev/core/android/bkb-instrument.gradle': '',
    });
    expect(await scriptPath(join(root, 'apps/mobile'))).toBe(
      '../../../../node_modules/@bkbdev/core/android/bkb-instrument.gradle',
    );
  });

  it('is one step of bkb init and part of its changed files', async () => {
    const root = await project({
      'babel.config.js': BABEL,
      'index.js': `import {AppRegistry} from 'react-native';\n`,
      [APP_GRADLE]: 'android {\n}\n',
    });
    const first = await runInit(context(root));
    expect(first.steps.map((entry) => entry.step)).toContain('gradle');
    expect(first.changedFiles).toContain(APP_GRADLE);
    expect((await runInit(context(root))).changedFiles).toEqual([]);
  });
});
