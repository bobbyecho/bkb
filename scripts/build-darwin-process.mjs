import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
export function buildDarwinProcess(directory) {
  if (process.platform !== 'darwin') return;
  const source = 'packages/agent/native/DarwinProcess.swift';
  const ast = execFileSync('xcrun', ['swiftc', '-dump-parse', source], {
    encoding: 'utf8',
    timeout: 30000,
  });
  const ranges = [
    ...ast.matchAll(/(?:func_decl|closure_expr) range=\[[^\n]*?:(\d+):\d+ - line:(\d+):\d+\]/g),
  ];
  if (!ranges.length) throw new Error('Swift compiler returned no function ranges.');
  for (const range of ranges)
    if (Number(range[2]) - Number(range[1]) + 1 > 80)
      throw new Error('Swift function exceeds 80 lines at ' + range[1]);
  execFileSync(
    'xcrun',
    ['swiftc', '-warnings-as-errors', '-O', source, '-o', join(directory, 'darwin-process')],
    { stdio: 'inherit', timeout: 60000 },
  );
}
