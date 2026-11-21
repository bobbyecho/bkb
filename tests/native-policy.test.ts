import { expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

it('enforces physical Java function length including blank lines', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'bkb-function-policy-'));
  const source = join(directory, 'Oversized.java');
  try {
    await writeFile(
      source,
      'class Oversized {\n  void capture() {\n' + '\n'.repeat(79) + '  }\n}\n',
    );
    const result = spawnSync('java', ['scripts/CheckJavaFunctions.java', source], {
      encoding: 'utf8',
      timeout: 10000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('maximum is 80');
    await writeFile(source, 'class Oversized { void capture() {} }\n');
    expect(() =>
      execFileSync('java', [resolve('scripts/CheckJavaFunctions.java'), source], {
        stdio: 'pipe',
        timeout: 10000,
      }),
    ).not.toThrow();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
