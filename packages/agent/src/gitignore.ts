import { execFile } from 'node:child_process';
import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

// true/false from `git check-ignore`; undefined outside a Git work tree or without Git.
export async function gitIgnored(root: string, file: string): Promise<boolean | undefined> {
  try {
    await promisify(execFile)('git', ['check-ignore', '-q', file], { cwd: root, timeout: 4000 });
    return true;
  } catch (error) {
    return (error as { code?: unknown }).code === 1 ? false : undefined;
  }
}

export async function gitTracked(root: string, file: string): Promise<boolean> {
  try {
    await promisify(execFile)('git', ['ls-files', '--error-unmatch', file], {
      cwd: root,
      timeout: 4000,
    });
    return true;
  } catch {
    return false;
  }
}

// Appends the file to .gitignore when Git says it is not ignored yet. Returns whether it did.
export async function ensureGitignored(root: string, file: string): Promise<boolean> {
  if ((await gitIgnored(root, file)) !== false) return false;
  const path = join(root, '.gitignore');
  const current = await readFile(path, 'utf8').catch(() => '');
  const prefix = current && !current.endsWith('\n') ? '\n' : '';
  await appendFile(path, `${prefix}${file}\n`);
  return true;
}
