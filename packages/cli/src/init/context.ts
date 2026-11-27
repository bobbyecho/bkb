import { writeFile } from 'node:fs/promises';
import type { PackageManager } from '@bkb/protocol/package-manager';
import type { InitEvent, StepStatus } from '../result';

export interface InstallOutcome {
  ok: boolean;
  detail?: string;
}

// Everything `init` needs from the outside world, so each step can be tested without it.
export interface InitContext {
  root: string;
  yes: boolean;
  dryRun: boolean;
  force: boolean;
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  home: string;
  // Asks a yes/no question; false without a terminal. `--yes` answers true.
  confirm: (question: string) => Promise<boolean>;
  install: (manager: PackageManager) => Promise<InstallOutcome>;
  // Called as the run goes, for a live terminal; absent for --json.
  progress?: (event: InitEvent) => void;
}

// Writes a file unless this is a dry run.
export async function applyFile(context: InitContext, path: string, text: string): Promise<void> {
  if (!context.dryRun) await writeFile(path, text);
}

export function changedStatus(context: InitContext): StepStatus {
  return context.dryRun ? 'planned' : 'done';
}

// "Added" in a real run, "Would add" in a dry run, so a report never claims a write that did not happen.
export function tense(context: InitContext, past: string, future: string): string {
  return context.dryRun ? future : past;
}
