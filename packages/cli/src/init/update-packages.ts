import { installCommand } from '@bkb/protocol/package-manager';
import type { StepResult } from '../result';
import { compareVersions } from '../versions';
import type { InitContext } from './context';
import type { BkbPackage, ProjectInfo } from './project';

// The @bkbdev packages older than `version`: they share one version, so they move together.
export function outdatedPackages(info: ProjectInfo, version: string): BkbPackage[] {
  return info.bkbPackages.filter(
    (item) => item.version !== undefined && (compareVersions(item.version, version) ?? 0) < 0,
  );
}

// One command per place the app lists them (devDependencies, dependencies), so none is moved.
export function updateCommands(
  info: ProjectInfo,
  outdated: BkbPackage[],
  version: string,
): string[] {
  return [true, false]
    .map((dev) => ({ dev, names: outdated.filter((item) => item.dev === dev) }))
    .filter((group) => group.names.length)
    .map((group) =>
      installCommand(
        info.manager,
        group.names.map((item) => `${item.name}@${version}`).join(' '),
        group.dev,
      ),
    );
}

const describe = (outdated: BkbPackage[], version: string): string =>
  outdated.map((item) => `${item.name} ${item.version ?? '?'} → ${version}`).join(', ');

// Brings the app's @bkbdev packages up to `version`: asks first (`--yes` answers), only reports
// in a dry run or a check, and prints the commands when the answer is no.
export async function updatePackagesStep(
  context: InitContext,
  info: ProjectInfo,
  version: string,
  step: string,
): Promise<StepResult> {
  const outdated = outdatedPackages(info, version);
  const commands = updateCommands(info, outdated, version);
  const summary = describe(outdated, version);
  if (!outdated.length)
    return { step, status: 'unchanged', message: `@bkbdev packages are at ${version} or newer.` };
  if (context.check)
    return {
      step,
      status: 'warning',
      message: `Update available: ${summary}`,
      instructions: commands.map((command) => `Run: ${command}`),
    };
  if (context.dryRun)
    return { step, status: 'planned', message: `Would run: ${commands.join(' && ')}` };
  if (!(await context.confirm(`Update ${summary} with "${commands.join(' && ')}"?`)))
    return {
      step,
      status: 'manual',
      message: `@bkbdev packages are older than ${version}.`,
      instructions: commands.map((command) => `Run: ${command}`),
    };
  for (const group of [true, false]) {
    const names = outdated
      .filter((item) => item.dev === group)
      .map((item) => `${item.name}@${version}`);
    if (!names.length) continue;
    const outcome = await context.install(info.manager, names, group);
    if (!outcome.ok)
      return {
        step,
        status: 'failed',
        message: `Update failed${outcome.detail ? `: ${outcome.detail}` : '.'}`,
        instructions: commands.map((command) => `Run it yourself: ${command}`),
      };
  }
  return { step, status: 'done', message: `Updated ${summary}.`, files: ['package.json'] };
}
