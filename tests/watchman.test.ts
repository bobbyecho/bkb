import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { refreshWatchman } from '../packages/agent/src/watchman';

const originalPath = process.env.PATH;
afterEach(() => {
  process.env.PATH = originalPath;
});

it('asks Watchman to forget the project and crawl it again', async () => {
  const bin = await mkdtemp(join(tmpdir(), 'bkb-watchman-'));
  const log = join(bin, 'calls.txt');
  await writeFile(join(bin, 'watchman'), '#!/bin/sh\necho "$@" >> ' + log + '\n');
  await chmod(join(bin, 'watchman'), 0o700);
  process.env.PATH = bin;
  await refreshWatchman('/work/app');
  expect((await readFile(log, 'utf8')).trim().split('\n')).toEqual([
    'watch-del /work/app',
    'watch-project /work/app',
  ]);
});

it('does nothing when Watchman is not installed', async () => {
  process.env.PATH = '/nonexistent';
  await expect(refreshWatchman('/work/app')).resolves.toBeUndefined();
});
