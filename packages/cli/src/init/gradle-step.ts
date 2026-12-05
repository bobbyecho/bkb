import { readFile, stat } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import type { StepResult } from '../result';
import { applyFile, changedStatus, tense } from './context';
import type { InitContext } from './context';
import type { ProjectInfo } from './project';

const step = 'gradle';
const APP_GRADLE = 'android/app/build.gradle';
const APP_GRADLE_KOTLIN = 'android/app/build.gradle.kts';
const ROOT_GRADLE = 'android/build.gradle';
const SCRIPT = 'node_modules/@bkbdev/core/android/bkb-instrument.gradle';
const ALREADY_APPLIED = /bkb-instrument\.gradle/;
// "com.android.tools.build:gradle:7.2.1": the Android Gradle Plugin the project pins, when it does.
const AGP_CLASSPATH = /com\.android\.tools\.build:gradle:(\d+)\.(\d+)/;
const MIN_AGP = { major: 7, minor: 2 };

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

// The script's path as android/app/build.gradle writes it. It follows the installed package
// (a monorepo can hoist node_modules above the app) and falls back to the usual
// `../../node_modules/...` when the package is not installed yet.
export async function scriptPath(root: string): Promise<string> {
  const appDirectory = join(root, 'android', 'app');
  let directory = root;
  for (let level = 0; level < 6; level++) {
    const candidate = join(directory, SCRIPT);
    if (await exists(candidate)) return relative(appDirectory, candidate).split(sep).join('/');
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return `../../${SCRIPT}`;
}

// True when the project pins an Android Gradle Plugin older than 7.2, the first with the
// instrumentation API. A project that pins none (React Native 0.73 and later take it from the
// React Native Gradle plugin) is assumed new enough.
export function agpTooOld(rootGradle: string): boolean {
  const match = AGP_CLASSPATH.exec(rootGradle);
  if (!match) return false;
  const [major, minor] = [Number(match[1]), Number(match[2])];
  return major < MIN_AGP.major || (major === MIN_AGP.major && minor < MIN_AGP.minor);
}

async function readIfPresent(path: string): Promise<string | undefined> {
  return readFile(path, 'utf8').catch(() => undefined);
}

function kotlinInstructions(path: string): string[] {
  return [
    `Add this line at the end of ${APP_GRADLE_KOTLIN}:`,
    `  apply(from = "${path}")`,
    'It turns on image library details for debug builds and can be removed at any time.',
  ];
}

// Adds the one line that turns on BKB's debug-only Gradle plugin in a React Native CLI app.
// Expo applies the same plugin through expo-module.config.json, so it needs no edit.
export async function gradleStep(context: InitContext, info: ProjectInfo): Promise<StepResult> {
  if (info.isExpo)
    return {
      step,
      status: 'unchanged',
      message: 'Expo applies the BKB Gradle plugin by itself: no android/app/build.gradle edit.',
    };
  const path = await scriptPath(info.root);
  const text = await readIfPresent(join(info.root, APP_GRADLE));
  if (text === undefined) {
    if (await exists(join(info.root, APP_GRADLE_KOTLIN)))
      return {
        step,
        status: 'manual',
        message: `${APP_GRADLE_KOTLIN} was not changed: BKB edits only Groovy build files.`,
        instructions: kotlinInstructions(path),
      };
    return {
      step,
      status: 'unchanged',
      message: `No ${APP_GRADLE}: no Android project to change.`,
    };
  }
  if (ALREADY_APPLIED.test(text))
    return { step, status: 'unchanged', message: `${APP_GRADLE} already applies the BKB plugin.` };
  const rootGradle = await readIfPresent(join(info.root, ROOT_GRADLE));
  if (rootGradle !== undefined && agpTooOld(rootGradle))
    return {
      step,
      status: 'unchanged',
      message: `The Android Gradle Plugin here is older than 7.2, which image library details need. ${APP_GRADLE} was not changed.`,
    };
  const separator = text.endsWith('\n') ? '' : '\n';
  const line = `apply from: "${path}"`;
  await applyFile(context, join(info.root, APP_GRADLE), `${text}${separator}${line}\n`);
  return {
    step,
    status: changedStatus(context),
    message: `${tense(context, 'Added', 'Would add')} \`${line}\` at the end of ${APP_GRADLE} (debug builds only; delete the line to turn it off).`,
    files: [APP_GRADLE],
  };
}
