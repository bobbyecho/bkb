import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  mergeShellEnvironment,
  parseShellEnvironment,
  readShellEnvironment,
  resetUserEnvironment,
  userEnvironment,
} from '../packages/agent/src/shell-env';

afterEach(resetUserEnvironment);

async function fakeShell(script: string): Promise<string> {
  const path = join(await mkdtemp(join(tmpdir(), 'bkb-shell-')), 'shell');
  await writeFile(path, `#!/bin/sh\n${script}\n`);
  await chmod(path, 0o755);
  return path;
}

describe('reading the shell environment', () => {
  it('takes what sits between the markers and ignores the shell’s own output', () => {
    const output =
      'Last login: today\n__BKB_ENV_START__{"GITHUB_TOKEN":"abc","N":1}__BKB_ENV_END__\nbye';
    expect(parseShellEnvironment(output)).toEqual({ GITHUB_TOKEN: 'abc' });
    expect(parseShellEnvironment('no markers')).toBeUndefined();
    expect(parseShellEnvironment('__BKB_ENV_START__{broken__BKB_ENV_END__')).toBeUndefined();
  });

  it('lets the shell win over BKB’s own variables, minus what only describes the shell', () => {
    const merged = mergeShellEnvironment(
      { PATH: '/usr/bin', HOME: '/home/a', PWD: '/app' },
      { PATH: '/opt/bin:/usr/bin', GITHUB_TOKEN: 'abc', PWD: '/shell', ELECTRON_RUN_AS_NODE: '1' },
    );
    expect(merged).toEqual({
      PATH: '/opt/bin:/usr/bin',
      HOME: '/home/a',
      PWD: '/app',
      GITHUB_TOKEN: 'abc',
    });
  });

  it('reads it from a shell that prints it', async () => {
    const shell = await fakeShell(
      `printf 'banner\\n__BKB_ENV_START__{"GITHUB_TOKEN":"abc"}__BKB_ENV_END__\\n'`,
    );
    expect(await readShellEnvironment({ shell })).toEqual({ GITHUB_TOKEN: 'abc' });
  });

  it('gives up on a shell that takes too long, and on one that cannot start', async () => {
    const slow = await fakeShell('sleep 5');
    expect(await readShellEnvironment({ shell: slow, timeoutMs: 200 })).toBeUndefined();
    expect(await readShellEnvironment({ shell: '/nonexistent/shell' })).toBeUndefined();
  });

  it('runs a real login shell that prints the environment', async () => {
    const env = await readShellEnvironment({ shell: '/bin/bash', timeoutMs: 20000 });
    expect(env?.HOME).toBe(process.env.HOME);
    expect(env?.PATH).toBeTruthy();
  });
});

describe('the user environment', () => {
  it('is read once, and falls back to BKB’s own with a reason', async () => {
    const first = await userEnvironment({ shell: '/nonexistent/shell' });
    expect(first.env).toBe(process.env);
    expect(first.problem).toContain('could not read your shell environment');
    expect(await userEnvironment({ shell: await fakeShell('true') })).toBe(first);
  });

  it('carries the shell’s variables over BKB’s', async () => {
    const shell = await fakeShell(
      `printf '__BKB_ENV_START__{"GITHUB_TOKEN":"from-zshrc"}__BKB_ENV_END__'`,
    );
    const { env, problem } = await userEnvironment({ shell });
    expect(problem).toBeUndefined();
    expect(env.GITHUB_TOKEN).toBe('from-zshrc');
    expect(env.HOME).toBe(process.env.HOME);
  });
});
