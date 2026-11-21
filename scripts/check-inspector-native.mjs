import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

export function checkInspectorNative(required = false) {
  const headers = 'fixtures/rn-070/ios/Pods/Headers/Public';
  if (process.platform !== 'darwin' || !existsSync(headers)) {
    if (required)
      throw new Error('Inspector native checks require macOS and prepared RN 0.70 Pods.');
    return;
  }
  const source = 'packages/sdk/inspector/ios/BKBInspector.m';
  const sdk = execFileSync('xcrun', ['--sdk', 'iphonesimulator', '--show-sdk-path'], {
    encoding: 'utf8',
  }).trim();
  const args = [
    'clang',
    '-x',
    'objective-c',
    '-fobjc-arc',
    '-isysroot',
    sdk,
    '-target',
    'arm64-apple-ios13.0-simulator',
    '-I',
    headers,
    '-I',
    headers + '/React-Core',
    '-fsyntax-only',
    '-Xclang',
    '-ast-dump=json',
    '-Xclang',
    '-ast-dump-filter=BKBInspector',
    source,
  ];
  const debug = execFileSync('xcrun', [...args, '-DDEBUG=1'], { encoding: 'utf8', timeout: 30000 });
  let methods = 0;
  for (const document of debug.trim().split(/\n(?=\{\n)/)) {
    methods += checkNativeRanges(JSON.parse(document), source);
  }
  if (methods < 3) throw new Error('Clang returned incomplete native inspector method ranges.');
  const release = execFileSync('xcrun', [...args, '-DDEBUG=0'], {
    encoding: 'utf8',
    timeout: 30000,
  });
  if (release.trim()) throw new Error('The release inspector must not declare a native module.');
  console.log('Inspector Objective-C syntax, 80-line functions and release exclusion passed.');
}
function checkNativeRanges(node, source) {
  let checked = 0;
  if (node.kind === 'ObjCMethodDecl' || node.kind === 'BlockDecl') {
    const begin = node.range?.begin?.expansionLoc ?? node.range?.begin;
    const end = node.range?.end?.expansionLoc ?? node.range?.end;
    if (begin?.file === source && begin.line && end?.line) {
      if (end.line - begin.line + 1 > 80)
        throw new Error('Native inspector function exceeds 80 lines at ' + begin.line);
      checked++;
    }
  }
  for (const child of node.inner ?? []) checked += checkNativeRanges(child, source);
  return checked;
}
