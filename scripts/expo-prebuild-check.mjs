import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { checksumFile } from './probes/evidence.mjs';
import { execute } from './probes/process.mjs';

const root = resolve('fixtures/expo-058');
const files = [
  'package.json',
  'app.json',
  'babel.config.js',
  'InspectorTarget.js',
  'inspector-probe.js',
  'android/build.gradle',
  'android/settings.gradle',
  'android/gradle.properties',
  'android/app/build.gradle',
  'android/app/src/main/AndroidManifest.xml',
  'android/app/src/main/java/dev/bkb/expo58/MainApplication.kt',
  'android/app/src/main/java/dev/bkb/expo58/MainActivity.kt',
];

async function configurationChecksums() {
  const checksums = {};
  for (const filename of files) checksums[filename] = await checksumFile(join(root, filename));
  return checksums;
}

const before = await configurationChecksums();
execute(
  process.execPath,
  ['node_modules/expo/bin/cli', 'prebuild', '--platform', 'android', '--no-install'],
  {
    cwd: root,
    env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' },
    timeout: 60000,
  },
);
const after = await configurationChecksums();
assert.deepEqual(after, before, 'Repeated Expo prebuild must preserve the fixture configuration.');
await mkdir('.bkb-local/evidence', { recursive: true });
await writeFile(
  '.bkb-local/evidence/expo-prebuild.json',
  JSON.stringify(
    {
      passed: true,
      capturedAt: new Date().toISOString(),
      scope: 'Expo 58 Android fixture, CNG defaults with opt-in development source metadata',
      checksums: after,
    },
    null,
    2,
  ),
);
console.log(
  'Expo prebuild repeated successfully without changing the checked application/native configuration.',
);
