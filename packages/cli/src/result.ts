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
  command: 'init' | 'import' | 'update';
  root: string;
  dryRun: boolean;
  steps: StepResult[];
  changedFiles: string[];
  // What to do next; empty when nothing changed.
  restart: string;
  // `bkb update` only: what is installed, what is published, and whether they differ.
  update?: { installed?: string; latest?: string; updateAvailable: boolean };
}

// What `init` tells the terminal while it runs, so each line appears as its step finishes and
// a question never arrives before the lines that lead up to it.
export interface ProjectSummary {
  name: string;
  root: string;
  engine: string;
  manager: string;
}

export type InitEvent =
  { kind: 'project'; project: ProjectSummary } | { kind: 'step'; step: StepResult };

const MARKS: Record<StepStatus, string> = {
  done: '✔',
  unchanged: '•',
  planned: '~',
  manual: '!',
  warning: '!',
  failed: '✖',
};

// ANSI colours only on a terminal that wants them; NO_COLOR and pipes get plain text.
const COLORS: Record<StepStatus, string> = {
  done: '32',
  unchanged: '90',
  planned: '36',
  manual: '33',
  warning: '33',
  failed: '31',
};

function paint(color: boolean, code: string, text: string): string {
  return color ? `\u001b[${code}m${text}\u001b[0m` : text;
}

export function formatHeader(
  project: ProjectSummary,
  dryRun: boolean,
  color: boolean,
  command: string = 'init',
): string {
  const title =
    paint(color, '1', `bkb ${command} · ${project.name}`) + (dryRun ? ' (dry run)' : '');
  return [
    title,
    paint(color, '90', `  ${project.engine} · ${project.manager} · ${project.root}`),
    '',
  ].join('\n');
}

export function formatStep(step: StepResult, color: boolean): string {
  const mark = paint(color, COLORS[step.status], MARKS[step.status]);
  const lines = [`${mark} ${paint(color, '1', step.step.padEnd(9))} ${step.message}`];
  for (const instruction of step.instructions ?? []) lines.push(`    ${instruction}`);
  return lines.join('\n');
}

// The closing block: what changed, what is left for the developer, and the Metro restart.
export function formatSummary(result: InitResult, color: boolean): string {
  const lines: string[] = [''];
  if (result.changedFiles.length) {
    lines.push(result.dryRun ? 'Files that would change:' : 'Changed files:');
    for (const file of result.changedFiles) lines.push(`  ${file}`);
    lines.push('');
  }
  const open = result.steps.filter((step) => step.status === 'manual' || step.status === 'warning');
  if (open.length)
    lines.push(
      paint(
        color,
        '33',
        `${open.length} to do yourself: ${open.map((s) => s.step).join(', ')} (see above).`,
      ),
    );
  else if (result.ok && result.dryRun) lines.push('Dry run finished. Nothing was written.');
  else if (result.ok && result.command !== 'update')
    lines.push(paint(color, '32', 'Setup is complete.'));
  if (result.restart) lines.push(`Next: ${result.restart}`);
  return lines.join('\n');
}
