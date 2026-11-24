import { installCommand } from '@bkb/protocol/package-manager';
import type { StepResult } from '../result';
import type { InitContext } from './context';
import type { ProjectInfo } from './project';

const step = 'install';

// `@bkb/core` is a dependency of the app. Without it the command is printed, or run after
// a yes (`--yes` skips the question). A dry run only reports it.
export async function installStep(context: InitContext, info: ProjectInfo): Promise<StepResult> {
  if (info.hasCore)
    return { step, status: 'unchanged', message: '@bkb/core is already a dependency.' };
  const command = installCommand(info.manager, '@bkb/core');
  if (context.dryRun) return { step, status: 'planned', message: `Would run: ${command}` };
  if (!(await context.confirm(`Install @bkb/core now with "${command}"?`)))
    return {
      step,
      status: 'manual',
      message: '@bkb/core is not installed yet.',
      instructions: [`Run: ${command}`],
    };
  const outcome = await context.install(info.manager);
  if (outcome.ok)
    return {
      step,
      status: 'done',
      message: `Installed @bkb/core (${command}).`,
      files: ['package.json'],
    };
  return {
    step,
    status: 'failed',
    message: `"${command}" failed${outcome.detail ? `: ${outcome.detail}` : '.'}`,
    instructions: [`Run it yourself: ${command}`],
  };
}
