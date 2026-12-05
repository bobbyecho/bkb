import { join } from 'node:path';
import { PAIRING_FILE } from '@bkb/protocol/bkb-config';
import { readJsonFile } from '../../../agent/src/json-file';
import { CliError } from '../result';
import type { InitResult, StepResult } from '../result';
import type { ProjectInfo } from './project';
import { babelStep } from './babel-step';
import { configSteps } from './config-step';
import type { InitContext } from './context';
import { entryStep } from './entry-step';
import { gradleStep } from './gradle-step';
import { legacyToken, registerStep } from './register-step';
import { installStep } from './install-step';
import { readProjectInfo } from './project';

const RESTART = 'Restart Metro with --reset-cache (Expo: --clear).';

function changedFiles(steps: StepResult[]): string[] {
  const files = new Set<string>();
  for (const step of steps) for (const file of step.files ?? []) files.add(file);
  return [...files];
}

function engineLabel(info: ProjectInfo): string {
  if (info.isExpo) return 'Expo';
  return info.hasExpoPackage
    ? 'React Native CLI (the expo package is used as a library)'
    : 'React Native CLI';
}

// `bkb init`: installs @bkbdev/core, writes bkb.config.json, adds the Babel plugin and the
// register import and, for a React Native CLI app, one Gradle line. Every step is idempotent: running it again changes nothing.
export async function runInit(context: InitContext): Promise<InitResult> {
  const info = await readProjectInfo(context.root);
  const resolved: InitContext = { ...context, root: info.root };
  const steps: StepResult[] = [];
  const record = (...done: StepResult[]): void => {
    for (const step of done) {
      steps.push(step);
      context.progress?.({ kind: 'step', step });
    }
  };
  context.progress?.({
    kind: 'project',
    project: { name: info.name, root: info.root, engine: engineLabel(info), manager: info.manager },
  });
  record(await installStep(resolved, info));
  const token = context.force ? undefined : await legacyToken(info);
  record(...(await configSteps(resolved, info)));
  record(await registerStep(resolved, info, token));
  record(await babelStep(resolved, info));
  record(await entryStep(resolved, info));
  record(await gradleStep(resolved, info));
  return {
    ok: steps.every((step) => step.status !== 'failed'),
    command: 'init',
    root: info.root,
    dryRun: context.dryRun,
    steps,
    changedFiles: changedFiles(steps),
    restart: RESTART,
  };
}

// `bkb import` (also `bkb register`): for a contributor who cloned a project that already has
// its bkb.config.json. It adds nothing to the project; it asks BKB to add the folder.
export async function runImport(context: InitContext): Promise<InitResult> {
  const info = await readProjectInfo(context.root);
  const file = (await readJsonFile(join(info.root, PAIRING_FILE))) as
    { projectId?: unknown } | undefined;
  if (typeof file?.projectId !== 'string')
    throw new CliError(`No ${PAIRING_FILE} in ${info.root}. Run: npx @bkbdev/cli init`);
  const step = await registerStep({ ...context, root: info.root }, info, await legacyToken(info));
  context.progress?.({ kind: 'step', step });
  return {
    ok: step.status !== 'failed',
    command: 'import',
    root: info.root,
    dryRun: context.dryRun,
    steps: [step],
    changedFiles: [],
    restart: RESTART,
  };
}
