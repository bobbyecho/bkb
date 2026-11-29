import { spawn } from 'node:child_process';
import { userInfo } from 'node:os';
import { killGroup } from './process-output';

const START = '__BKB_ENV_START__';
const END = '__BKB_ENV_END__';
const TIMEOUT_MS = 15000;

// Variables that describe the shell process that printed them, or the Electron runtime that was
// used to print them, not the user's setup.
const DROPPED = /^(ELECTRON_.*|BKB_SHELL_ENV|PWD|OLDPWD|SHLVL|_)$/;

export interface ShellEnvironmentOptions {
  shell?: string;
  // The program that prints the environment; the agent's own runtime by default.
  execPath?: string;
  timeoutMs?: number;
  platform?: NodeJS.Platform;
}

function quoted(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

// The environment printed between the markers; a shell's own startup output around it (a
// banner, a message from a profile script) is ignored.
export function parseShellEnvironment(output: string): Record<string, string> | undefined {
  const from = output.indexOf(START);
  const to = output.indexOf(END, from + START.length);
  if (from < 0 || to < 0) return undefined;
  try {
    const value = JSON.parse(output.slice(from + START.length, to)) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const entries = Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    );
    return Object.fromEntries(entries);
  } catch {
    return undefined;
  }
}

// The shell's variables win over BKB's own, so a build sees what a terminal would.
export function mergeShellEnvironment(
  base: NodeJS.ProcessEnv,
  shell: Record<string, string>,
): NodeJS.ProcessEnv {
  const merged: NodeJS.ProcessEnv = { ...base };
  for (const [name, value] of Object.entries(shell)) if (!DROPPED.test(name)) merged[name] = value;
  return merged;
}

// Runs the user's login shell, interactive so that `.zshrc` runs as well as the profile, and
// has it print its environment, the way VS Code does. Undefined when that fails or takes too
// long: the caller keeps the environment it has.
export function readShellEnvironment(
  options: ShellEnvironmentOptions = {},
): Promise<Record<string, string> | undefined> {
  if ((options.platform ?? process.platform) === 'win32') return Promise.resolve(undefined);
  const shell = options.shell ?? process.env.SHELL ?? userInfo().shell ?? '/bin/zsh';
  const code = `process.stdout.write("${START}"+JSON.stringify(process.env)+"${END}")`;
  const command = `ELECTRON_RUN_AS_NODE=1 ${quoted(options.execPath ?? process.execPath)} -e ${quoted(code)}`;
  return new Promise((resolve) => {
    let output = '';
    let done = false;
    const child = spawn(shell, ['-i', '-l', '-c', command], {
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, BKB_SHELL_ENV: '1' },
    });
    const finish = (value: Record<string, string> | undefined): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (child.pid) killGroup(child.pid);
      resolve(value);
    };
    const timer = setTimeout(() => finish(undefined), options.timeoutMs ?? TIMEOUT_MS);
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
    child.once('error', () => finish(undefined));
    child.once('close', () => finish(parseShellEnvironment(output)));
  });
}

export interface UserEnvironment {
  env: NodeJS.ProcessEnv;
  // Why the shell's environment was not used; the caller shows it once.
  problem?: string;
}

let cached: Promise<UserEnvironment> | undefined;

// BKB's environment with the user's shell environment on top, read once per session. A build,
// Metro and a preflight command all see it, so GITHUB_TOKEN from `.zshrc`, JAVA_HOME and a
// Node from nvm are there although BKB was opened from the Dock.
export function userEnvironment(options?: ShellEnvironmentOptions): Promise<UserEnvironment> {
  cached ??= readShellEnvironment(options).then((shell) =>
    shell
      ? { env: mergeShellEnvironment(process.env, shell) }
      : {
          env: process.env,
          problem:
            'BKB could not read your shell environment, so builds and preflight commands run with BKB’s own. Start BKB from a terminal to give them yours.',
        },
  );
  return cached;
}

// For tests: forget what was read.
export function resetUserEnvironment(): void {
  cached = undefined;
}
