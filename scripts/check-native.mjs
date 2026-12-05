import { execFileSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { checkInspectorNative } from './check-inspector-native.mjs';

async function javaSources(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await javaSources(path)));
    else if (entry.name.endsWith('.java')) files.push(path);
  }
  return files;
}

const sources = [
  ...(await javaSources('fixtures/rn-062/android/app/src/main/java')),
  ...(await javaSources('packages/sdk/android/src')),
  ...(await javaSources('packages/sdk/android/bkb-network-gradle-plugin/src')),
  ...(await javaSources('packages/sdk/android-tests/src')),
];
checkInspectorNative();
execFileSync(
  'java',
  ['scripts/CheckJavaFunctions.java', 'scripts/CheckJavaFunctions.java', ...sources],
  { stdio: 'inherit' },
);
