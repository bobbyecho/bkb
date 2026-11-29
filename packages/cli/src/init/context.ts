import { writeFile } from 'node:fs/promises';
import type { PackageManager } from '@bkb/protocol/package-manager';
import type { InitEvent, StepStatus } from '../result';

export interface InstallOutcome {
  ok: boolean;
  detail?: string;
}

export type LatestOutcome = { ok: true; version: string } | { ok: false; detail: string };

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
  // Installs packages with the app's package manager; `dev` adds them as devDependencies.
  install: (manager: PackageManager, packages: string[], dev: boolean) => Promise<InstallOutcome>;
  // The version of this CLI, which is also the version of @bkbdev/core it works with.
  cliVersion?: string;
  // The newest published version of @bkbdev/core, from the registry (`bkb update` only).
  latestVersion?: () => Promise<LatestOutcome>;
  // Report what an update would do and change nothing (`bkb update --check`).
  check?: boolean;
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
