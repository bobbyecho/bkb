import { CliError } from './result';
import type { InitResult, StepResult } from './result';
import type { InitContext } from './init/context';
import { readProjectInfo } from './init/project';
import { outdatedPackages, updateCommands, updatePackagesStep } from './init/update-packages';
import { compareVersions } from './versions';

const RESTART = 'Restart Metro with --reset-cache (Expo: --clear).';

// The CLI that is running is older than the published one: the next run should fetch the latest.
function cliStep(cliVersion: string | undefined, latest: string): StepResult | undefined {
  if (!cliVersion || (compareVersions(cliVersion, latest) ?? 0) >= 0) return undefined;
  return {
    step: 'cli',
    status: 'warning',
    message: `This bkb is ${cliVersion}; ${latest} is the latest.`,
    instructions: ['Next time run: npx @bkbdev/cli@latest update'],
  };
}

// `bkb update`: brings @bkbdev/core and the plugins the app uses up to the newest published
// version. It touches package.json and the lockfile through the package manager, and nothing else.
export async function runUpdate(context: InitContext): Promise<InitResult> {
  const info = await readProjectInfo(context.root);
  if (!info.hasCore)
    throw new CliError('@bkbdev/core is not installed here. Run: npx @bkbdev/cli init');
  context.progress?.({
    kind: 'project',
    project: { name: info.name, root: info.root, engine: '', manager: info.manager },
  });
  const installed = info.bkbPackages.find((item) => item.name === '@bkbdev/core')?.version;
  const latest = (await context.latestVersion?.()) ?? { ok: false as const, detail: 'no registry' };
  const steps: StepResult[] = [];
  const record = (...done: Array<StepResult | undefined>): void => {
    for (const step of done)
      if (step) {
        steps.push(step);
        context.progress?.({ kind: 'step', step });
      }
  };
  if (!latest.ok) {
    record({
      step: 'update',
      status: 'failed',
      message: `Could not ask npm for the latest version: ${latest.detail}`,
      instructions: ['Check your network and registry settings, then run: bkb update'],
    });
    return finish(context, info.root, steps, {
      ...(installed ? { installed } : {}),
      updateAvailable: false,
    });
  }
  const outdated = outdatedPackages(info, latest.version);
  record(await updateStep({ ...context, root: info.root }, info, latest.version));
  record(cliStep(context.cliVersion, latest.version));
  return finish(context, info.root, steps, {
    ...(installed ? { installed } : {}),
    latest: latest.version,
    updateAvailable: outdated.length > 0,
  });
}

async function updateStep(
  context: InitContext,
  info: Awaited<ReturnType<typeof readProjectInfo>>,
  latest: string,
): Promise<StepResult> {
  const unknown = info.bkbPackages.filter((item) => item.version === undefined);
  if (!outdatedPackages(info, latest).length && unknown.length) {
    return {
      step: 'update',
      status: 'warning',
      message: `Could not tell which version of ${unknown.map((item) => item.name).join(', ')} is installed.`,
      instructions: updateCommands(info, unknown, latest).map((command) => `Run: ${command}`),
    };
  }
  const step = await updatePackagesStep(context, info, latest, 'update');
  return step.status === 'unchanged'
    ? { ...step, message: `@bkbdev/core ${latest} is the latest version.` }
    : step;
}

function finish(
  context: InitContext,
  root: string,
  steps: StepResult[],
  update: NonNullable<InitResult['update']>,
): InitResult {
  const changed = steps.some((step) => step.status === 'done');
  return {
    ok: steps.every((step) => step.status !== 'failed'),
    command: 'update',
    root,
    dryRun: context.dryRun,
    steps,
    changedFiles: changed ? ['package.json'] : [],
    restart: changed ? RESTART : '',
    update,
  };
}
