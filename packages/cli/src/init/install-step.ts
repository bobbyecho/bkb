import { installCommand } from '@bkb/protocol/package-manager';
import { compareVersions } from '../versions';
import type { StepResult } from '../result';
import type { InitContext } from './context';
import type { ProjectInfo } from './project';
import { updatePackagesStep } from './update-packages';

const step = 'install';

// @bkbdev/core is already there. When it is older than this CLI the packages are brought up to
// the CLI's version: a newer bkb.config.json is not read by an older SDK.
async function installedStep(context: InitContext, info: ProjectInfo): Promise<StepResult> {
  const core = info.bkbPackages.find((item) => item.name === '@bkbdev/core')?.version;
  const older =
    context.cliVersion && core ? (compareVersions(core, context.cliVersion) ?? 0) < 0 : false;
  if (!older || !context.cliVersion)
    return { step, status: 'unchanged', message: '@bkbdev/core is already installed.' };
  return updatePackagesStep(context, info, context.cliVersion, step);
}

// `@bkbdev/core` is installed as a devDependency of the app (`-D`): it only matters while developing. Without it the command is printed, or run after
// a yes (`--yes` skips the question). A dry run only reports it.
export async function installStep(context: InitContext, info: ProjectInfo): Promise<StepResult> {
  if (info.hasCore) return installedStep(context, info);
  const command = installCommand(info.manager, '@bkbdev/core');
  if (context.dryRun) return { step, status: 'planned', message: `Would run: ${command}` };
  if (!(await context.confirm(`Install @bkbdev/core now with "${command}"?`)))
    return {
      step,
      status: 'manual',
      message: '@bkbdev/core is not installed yet.',
      instructions: [`Run: ${command}`],
    };
  const outcome = await context.install(info.manager, ['@bkbdev/core'], true);
  if (outcome.ok)
    return {
      step,
      status: 'done',
      message: `Installed @bkbdev/core (${command}).`,
      files: ['package.json'],
    };
  return {
    step,
    status: 'failed',
    message: `"${command}" failed${outcome.detail ? `: ${outcome.detail}` : '.'}`,
    instructions: [`Run it yourself: ${command}`],
  };
}
