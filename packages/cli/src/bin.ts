import { runCli } from './main';

declare const BKB_CLI_VERSION: string;

runCli(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  platform: process.platform,
  version: BKB_CLI_VERSION,
  color: !!process.stdout.isTTY && !process.env.NO_COLOR,
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
}).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`bkb: ${String(error)}\n`);
    process.exitCode = 1;
  },
);
