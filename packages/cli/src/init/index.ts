import type { InitResult, StepResult } from '../result';
import { babelStep } from './babel-step';
import { configSteps } from './config-step';
import type { InitContext } from './context';
import { entryStep } from './entry-step';
import { installStep } from './install-step';
import { readProjectInfo } from './project';

const RESTART = 'Restart Metro with --reset-cache (Expo: --clear).';

function changedFiles(steps: StepResult[]): string[] {
  const files = new Set<string>();
  for (const step of steps) for (const file of step.files ?? []) files.add(file);
  return [...files];
}

// `bkb init`: installs @bkb/core, writes bkb.config.json, adds the Babel plugin and the
// register import. Every step is idempotent: running it again changes nothing.
export async function runInit(context: InitContext): Promise<InitResult> {
  const info = await readProjectInfo(context.root);
  const resolved: InitContext = { ...context, root: info.root };
  const steps: StepResult[] = [await installStep(resolved, info)];
  steps.push(...(await configSteps(resolved, info)));
  steps.push(await babelStep(resolved, info), await entryStep(resolved, info));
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
