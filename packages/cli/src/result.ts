// What a command did, in a shape that prints for people and serializes for agents.
export type StepStatus = 'done' | 'unchanged' | 'planned' | 'manual' | 'warning' | 'failed';

export interface StepResult {
  step: string;
  status: StepStatus;
  message: string;
  // Files this step changed (or would change in a dry run); absent when it changed none.
  files?: string[];
  // Commands or edits the developer has to make when BKB did not.
  instructions?: string[];
}

export class CliError extends Error {}

export interface InitResult {
  ok: boolean;
  command: 'init';
  root: string;
  dryRun: boolean;
  steps: StepResult[];
  changedFiles: string[];
  restart: string;
}

const MARKS: Record<StepStatus, string> = {
  done: '+',
  unchanged: '=',
  planned: '~',
  manual: '!',
  warning: '!',
  failed: 'x',
};

export function formatHuman(result: InitResult): string {
  const lines = [result.dryRun ? 'bkb init (dry run, nothing was written)' : 'bkb init', ''];
  for (const step of result.steps) {
    lines.push(`${MARKS[step.status]} ${step.step}: ${step.message}`);
    for (const instruction of step.instructions ?? []) lines.push(`    ${instruction}`);
  }
  if (result.changedFiles.length) {
    lines.push('', result.dryRun ? 'Files that would change:' : 'Changed files:');
    for (const file of result.changedFiles) lines.push(`  ${file}`);
  }
  lines.push('', result.restart);
  return lines.join('\n');
}
