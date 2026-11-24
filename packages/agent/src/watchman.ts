import { execFile } from 'node:child_process';
import { delimiter } from 'node:path';

const STEP_TIMEOUT_MS = 5000;
const EXTRA_PATHS = ['/opt/homebrew/bin', '/usr/local/bin'];

function run(args: string[]): Promise<void> {
  const PATH = [process.env.PATH ?? '', ...EXTRA_PATHS].join(delimiter);
  return new Promise((resolve) => {
    // Best effort: Watchman is optional, so a missing binary or a failure is not an error.
    execFile('watchman', args, { timeout: STEP_TIMEOUT_MS, env: { ...process.env, PATH } }, () =>
      resolve(),
    );
  });
}

// Makes Watchman forget a project and crawl it again. After a reinstall, Metro would
// otherwise read Watchman's old file list and fail with "Unable to resolve module".
export async function refreshWatchman(root: string): Promise<void> {
  await run(['watch-del', root]);
  await run(['watch-project', root]);
}
