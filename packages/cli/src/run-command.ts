import { execFile, spawn } from 'child_process';
import { createInterface } from 'readline';
import { installCommand } from '@bkb/protocol/package-manager';
import type { PackageManager } from '@bkb/protocol/package-manager';
import type { InstallOutcome, LatestOutcome } from './init/context';
import { parseVersion } from './versions';

// Runs the package manager's install command in the app folder. With `quiet` (--json) its
// output is not shown, so stdout stays machine readable.
export function installPackages(
  root: string,
  manager: PackageManager,
  packages: string[],
  dev: boolean,
  quiet: boolean,
): Promise<InstallOutcome> {
  const [program = manager, ...args] = installCommand(manager, packages.join(' '), dev).split(' ');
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

// The newest published version of a package, asked of npm so the project's registry settings
// apply. `npm view` ships with Node, and works on the oldest Node the CLI supports.
export function latestVersion(packageName: string): Promise<LatestOutcome> {
  return new Promise((resolve) => {
    execFile(
      'npm',
      ['view', packageName, 'version'],
      { timeout: 15000, shell: process.platform === 'win32' },
      (error, stdout) => {
        const version = String(stdout).trim();
        if (error || !parseVersion(version))
          resolve({
            ok: false,
            detail: error ? (error.message.split('\n')[0] ?? 'npm failed') : 'no version',
          });
        else resolve({ ok: true, version });
      },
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
