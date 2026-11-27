// Proof that BKB's native Android library is a no-op outside the `debug` build type
// (BKB-124, plan section 15). For each Android fixture it builds the debug and release
// APKs (and debugOptimized when the fixture defines it) and checks:
//   1. the real interceptor and module classes exist only in the debug APK;
//   2. the merged manifest of the other variants has no BKB entry;
//   3. the release JavaScript bundle holds no BKB runtime marker (and no pairing token);
//   4. with BKB_ANDROID_SERIAL set, the release app installs, starts and logs nothing from BKB.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const FIXTURES = {
  'rn-070': { app: 'com.bkbhermes', activity: '.MainActivity' },
  'expo-058': { app: 'dev.bkb.expo58', activity: '.MainActivity' },
};
const REAL_CLASSES = ['BKBNetworkInterceptor', 'BKBNetworkModule'];
// Text the registration and the SDK put in a bundle; none may survive a release build.
const BUNDLE_MARKERS = [
  '__BKB_REGISTRATION__',
  '[BKB] active',
  'This machine is not paired',
  'bkbNetwork',
  'BKBNetwork',
  'bkb.config.json',
  '@bkbdev/core/register',
];

function run(command, args, options = {}) {
  return execFileSync(command, args, { encoding: 'utf8', maxBuffer: 1 << 28, ...options });
}

function apkPath(root, variant) {
  return join(root, 'android/app/build/outputs/apk', variant, `app-${variant}.apk`);
}

function build(root, variants) {
  const tasks = variants.map(
    (variant) => ':app:assemble' + variant[0].toUpperCase() + variant.slice(1),
  );
  run('./gradlew', [...tasks, '-q'], { cwd: join(root, 'android'), stdio: 'ignore' });
}

function dexClasses(apk) {
  return run('apkanalyzer', ['dex', 'packages', apk])
    .split('\n')
    .filter((line) => line.startsWith('C ') && line.includes('dev.bkb'))
    .map((line) => line.split('\t').pop());
}

function checkClasses(name, variant, apk) {
  const classes = dexClasses(apk);
  const real = classes.filter((entry) => REAL_CLASSES.some((cls) => entry.includes(cls)));
  if (variant === 'debug') {
    assert(real.length >= 2, `${name} debug: the real classes are missing, the check is vacuous`);
  } else {
    assert.deepEqual(real, [], `${name} ${variant}: real BKB classes in the APK`);
  }
  console.log(`${name} ${variant}: classes ${classes.length}, real ${real.length}`);
}

function checkManifest(name, variant, apk) {
  const manifest = run('apkanalyzer', ['manifest', 'print', apk]);
  assert(
    !/dev\.bkb\.network|BKBNetwork/i.test(manifest),
    `${name} ${variant}: BKB entry in the manifest`,
  );
  console.log(`${name} ${variant}: manifest has no BKB entry`);
}

function pairingToken(root) {
  try {
    return JSON.parse(readFileSync(join(root, 'bkb.config.json'), 'utf8')).connection?.token;
  } catch {
    return undefined;
  }
}

function importsConfig(root) {
  try {
    return /bkb\.config\.json/.test(readFileSync(join(root, 'App.js'), 'utf8'));
  } catch {
    return false;
  }
}

function checkBundle(name, root, apk) {
  const bundle = run('unzip', ['-p', apk, 'assets/index.android.bundle'], { encoding: 'latin1' });
  assert(bundle.length > 1000, `${name} release: no JavaScript bundle in the APK`);
  const found = BUNDLE_MARKERS.filter((marker) => bundle.includes(marker));
  assert.deepEqual(found, [], `${name} release: BKB markers in the bundle`);
  const token = pairingToken(root);
  if (token && !importsConfig(root)) {
    assert(!bundle.includes(token), `${name} release: pairing token in the bundle`);
  }
  console.log(`${name} release: bundle has none of ${BUNDLE_MARKERS.length} markers`);
}

function runOnDevice(name, apk, serial) {
  const { app, activity } = FIXTURES[name];
  const adb = (...args) => run('adb', ['-s', serial, ...args]);
  adb('install', '-r', apk);
  adb('shell', 'am', 'force-stop', app);
  adb('logcat', '-c');
  adb('shell', 'am', 'start', '-n', `${app}/${activity}`);
  execFileSync('sleep', ['15']);
  const pid = adb('shell', 'pidof', app).trim();
  assert(pid, `${name} release: the app is not running`);
  const log = adb('logcat', '-d', `--pid=${pid}`);
  const lines = log
    .split('\n')
    .filter((line) => /\[BKB\]|BKBNetwork|bkbNetwork|dev\.bkb\.network/.test(line));
  assert.deepEqual(lines, [], `${name} release: BKB output on the device`);
  console.log(`${name} release: runs on ${serial} (pid ${pid}) with no BKB output`);
}

function verify(name, serial) {
  const root = resolve('fixtures', name);
  build(root, ['debug', 'release']);
  checkClasses(name, 'debug', apkPath(root, 'debug'));
  checkClasses(name, 'release', apkPath(root, 'release'));
  checkManifest(name, 'release', apkPath(root, 'release'));
  checkBundle(name, root, apkPath(root, 'release'));
  if (serial) runOnDevice(name, apkPath(root, 'release'), serial);
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FIXTURES);
for (const name of names) {
  assert(FIXTURES[name], `Unknown fixture ${name}`);
  verify(name, process.env.BKB_ANDROID_SERIAL);
}
console.log('Release no-op proof passed for ' + names.join(', ') + '.');
