import { homedir } from 'os';
import { resolve } from 'path';
import { parseArgs } from './args';
import type { CliOptions } from './args';
import { runInit } from './init';
import type { InitContext } from './init/context';
import { CliError, formatHeader, formatStep, formatSummary } from './result';
import type { InitEvent, InitResult } from './result';
import { askYesNo, installCore } from './run-command';

const HELP = `bkb: set up a React Native or Expo project for BKB

Usage
  bkb init [folder] [--yes] [--dry-run] [--force] [--json]

Commands
  init        Install @bkbdev/core as a devDependency, write bkb.config.json, add the
              Babel plugin and the register import. Safe to run again.

Options
  --yes, -y   Answer yes to questions (install, entry wrapper)
  --dry-run   Show what would change without writing anything
  --force     Regenerate bkb.config.json with a new project ID and token
  --json      Print one JSON object instead of text; never asks questions
  --help      Show this help
`;

export interface CliEnvironment {
  cwd: string;
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  version: string;
  // Colour the report; false for a pipe or NO_COLOR.
  color?: boolean;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

function initContext(options: CliOptions, environment: CliEnvironment): InitContext {
  const root = resolve(environment.cwd, options.directory ?? '.');
  return {
    root,
    yes: options.yes,
    dryRun: options.dryRun,
    force: options.force,
    env: environment.env,
    platform: environment.platform,
    home: homedir(),
    // --json never prompts: a question would corrupt the machine-readable output.
    confirm: (question) =>
      options.yes
        ? Promise.resolve(true)
        : options.json
          ? Promise.resolve(false)
          : askYesNo(question),
    install: (manager) => installCore(root, manager, options.json),
    // The text report streams step by step; --json prints one object at the end.
    ...(options.json ? {} : { progress: (event) => printEvent(event, options, environment) }),
  };
}

function printEvent(event: InitEvent, options: CliOptions, environment: CliEnvironment): void {
  const color = environment.color ?? false;
  environment.stdout(
    (event.kind === 'project'
      ? formatHeader(event.project, options.dryRun, color)
      : formatStep(event.step, color)) + '\n',
  );
}

function printResult(result: InitResult, options: CliOptions, environment: CliEnvironment): void {
  environment.stdout(
    options.json
      ? JSON.stringify(result, null, 2) + '\n'
      : formatSummary(result, environment.color ?? false) + '\n',
  );
}

function printError(message: string, options: CliOptions, environment: CliEnvironment): void {
  if (options.json) environment.stdout(JSON.stringify({ ok: false, error: message }) + '\n');
  else environment.stderr(`bkb: ${message}\n`);
}

// Returns the process exit code: 0 done, 1 a step failed or the input was invalid, 2 usage.
export async function runCli(argv: string[], environment: CliEnvironment): Promise<number> {
  const options = parseArgs(argv);
  if (options.version) {
    environment.stdout(environment.version + '\n');
    return 0;
  }
  if (options.help || !options.command) {
    environment.stdout(HELP);
    return options.help ? 0 : 2;
  }
  if (options.command !== 'init' || options.unknown.length) {
    const wrong = options.unknown[0] ?? options.command;
    printError(
      `Unknown ${options.unknown.length ? 'option' : 'command'} "${wrong}". Try: bkb --help`,
      options,
      environment,
    );
    return 2;
  }
  try {
    const result = await runInit(initContext(options, environment));
    printResult(result, options, environment);
    return result.ok ? 0 : 1;
  } catch (error) {
    printError(
      error instanceof CliError ? error.message : `Unexpected error: ${String(error)}`,
      options,
      environment,
    );
    return 1;
  }
}
