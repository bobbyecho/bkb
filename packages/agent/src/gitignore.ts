import { execFile } from 'node:child_process';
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
