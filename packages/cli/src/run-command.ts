import { spawn } from 'child_process';
import { createInterface } from 'readline';
import { installCommand } from '@bkb/protocol/package-manager';
import type { PackageManager } from '@bkb/protocol/package-manager';
import type { InstallOutcome } from './init/context';

// Runs the package manager's install command in the app folder. With `quiet` (--json) its
// output is not shown, so stdout stays machine readable.
export function installCore(
  root: string,
  manager: PackageManager,
  quiet: boolean,
): Promise<InstallOutcome> {
  const [program = manager, ...args] = installCommand(manager, '@bkbdev/core').split(' ');
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      cwd: root,
      stdio: quiet ? 'ignore' : ['ignore', 2, 2],
      shell: process.platform === 'win32',
    });
    child.once('error', (error) => resolve({ ok: false, detail: error.message }));
    child.once('exit', (code) =>
      resolve(code === 0 ? { ok: true } : { ok: false, detail: `exit code ${String(code)}` }),
    );
  });
}

// A yes/no question on the terminal; Enter means yes. Without a terminal (CI, an agent) the
// answer is no.
export function askYesNo(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return Promise.resolve(false);
  const lines = createInterface({ input: process.stdin, output: process.stderr });
  return new Promise((resolve) => {
    lines.question(`\n${question} [Y/n] `, (answer) => {
      lines.close();
      resolve(!/^n(o)?$/i.test(answer.trim()));
    });
  });
}
