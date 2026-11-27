import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE = 'packages/agent/native/DarwinProcess.swift';

// The 80-line function policy applies to the Swift helper too.
function checkFunctionLengths() {
  const ast = execFileSync('xcrun', ['swiftc', '-dump-parse', SOURCE], {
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
}

function compile(output, extraArguments = []) {
  execFileSync(
    'xcrun',
    ['swiftc', '-warnings-as-errors', '-O', ...extraArguments, SOURCE, '-o', output],
    { stdio: 'inherit', timeout: 120000 },
  );
}

// Development build: this Mac's architecture and the OS it runs, which is all `pnpm dev` needs.
export function buildDarwinProcess(directory) {
  if (process.platform !== 'darwin') return;
  checkFunctionLengths();
  compile(join(directory, 'darwin-process'));
}

// Release build: one file for Apple Silicon and Intel, and no newer an OS requirement than
// `minimumMacOS` (the app's own). A plain build targets the OS of the Mac that made it, so a
// helper built on macOS 15 would not start on macOS 13.
export function buildUniversalDarwinProcess(output, minimumMacOS) {
  checkFunctionLengths();
  const parts = ['arm64', 'x86_64'].map((arch) => {
    const part = `${output}.${arch}`;
    compile(part, ['-target', `${arch}-apple-macos${minimumMacOS}`]);
    return part;
  });
  execFileSync('lipo', ['-create', ...parts, '-output', output]);
  for (const part of parts) rmSync(part);
}
