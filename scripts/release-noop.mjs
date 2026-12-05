// Proof that BKB's native Android library is a no-op outside the `debug` build type
// (BKB-124, plan section 15; BKB-229 for the Gradle plugin). For each Android fixture it builds
// the debug and release APKs (and debugOptimized when the fixture defines it) and checks:
//   1. the debug APK has the real classes, the inserted OkHttp hook call and the detection asset
//      (so the checks below are not vacuous);
//   2. every other variant holds only the stub classes of `dev.bkb`, none of the plugin's
//      inserted-call strings, no detection asset, and an OkHttp constructor without BKB;
//   3. the merged manifest of the other variants has no BKB entry;
//   4. the release JavaScript bundle holds no BKB runtime marker (and no pairing token);
//   5. with BKB_ANDROID_SERIAL set, the release app installs, starts and logs nothing from BKB.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const FIXTURES = {
  'rn-070': { app: 'com.bkbhermes', activity: '.MainActivity', variants: ['debug', 'release'] },
  'expo-058': {
    app: 'dev.bkb.expo58',
    activity: '.MainActivity',
    variants: ['debug', 'release', 'debugOptimized'],
  },
};
const REAL_CLASSES = ['BKBNetworkInterceptor', 'BKBNetworkModule', 'BKBHooks'];
// The only `dev.bkb.network` classes a non-debug APK may hold: the package registration, the
// empty capture stub and the generated resource and build constants.
const STUB_CLASSES = /\.(BKBNetworkPackage|BKBNetworkCapture|R(\$\w+)?|BuildConfig)$/;
// What the Gradle plugin inserts or adds; none may appear in a non-debug dex or APK.
const INSERTED_STRINGS = ['BKBHooks', 'okHttpClientBuilder', 'adapterBuilder', 'BKBAdapters'];
const NATIVE_IMAGES_ASSET = 'assets/bkb-native-images.json';
const OKHTTP_CONSTRUCTOR = '<init>(Lokhttp3/OkHttpClient$Builder;)V';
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

// BKB_SKIP_BUNDLE=1 leaves out the JavaScript bundle step and the bundle check. A git worktree
// that links a fixture's node_modules needs it: Metro does not follow the links.
const SKIP_BUNDLE = process.env.BKB_SKIP_BUNDLE === '1';

function build(root, variants) {
  const tasks = variants.map(
    (variant) => ':app:assemble' + variant[0].toUpperCase() + variant.slice(1),
  );
  const skipped = SKIP_BUNDLE
    ? variants
        .filter((variant) => variant !== 'debug')
        .flatMap((variant) => [
          '-x',
          ':app:bundle' + variant[0].toUpperCase() + variant.slice(1) + 'JsAndAssets',
        ])
    : [];
  // The fixtures build on different JDKs (RN 0.70 on 11, Expo on 17) while apkanalyzer needs 17:
  // BKB_GRADLE_JAVA_HOME gives Gradle its own JDK.
  const env = { ...process.env };
  if (process.env.BKB_GRADLE_JAVA_HOME) env.JAVA_HOME = process.env.BKB_GRADLE_JAVA_HOME;
  run('./gradlew', [...tasks, ...skipped, '-q'], {
    cwd: join(root, 'android'),
    stdio: 'ignore',
    env,
  });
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
    assert(real.length >= 3, `${name} debug: the real classes are missing, the check is vacuous`);
  } else {
    assert.deepEqual(real, [], `${name} ${variant}: real BKB classes in the APK`);
    const extra = classes.filter(
      (entry) => entry.startsWith('dev.bkb.network.') && !STUB_CLASSES.test(entry),
    );
    assert.deepEqual(extra, [], `${name} ${variant}: dev.bkb.network classes beyond the stubs`);
  }
  console.log(`${name} ${variant}: classes ${classes.length}, real ${real.length}`);
}

function dexFiles(apk) {
  return run('unzip', ['-Z1', apk])
    .split('\n')
    .filter((entry) => /^classes\d*\.dex$/.test(entry));
}

function checkInsertedStrings(name, variant, apk) {
  const found = new Set();
  for (const dex of dexFiles(apk)) {
    const bytes = execFileSync('unzip', ['-p', apk, dex], { maxBuffer: 1 << 28 });
    for (const text of INSERTED_STRINGS) if (bytes.includes(text)) found.add(text);
  }
  assert.deepEqual([...found], [], `${name} ${variant}: plugin strings in the dex`);
  const entries = run('unzip', ['-Z1', apk]).split('\n');
  assert(!entries.includes(NATIVE_IMAGES_ASSET), `${name} ${variant}: detection asset in the APK`);
  console.log(`${name} ${variant}: no inserted-call strings, no detection asset`);
}

// The OkHttp constructor the plugin rewrites in debug. R8 renames it in a minified build; the
// class and string checks cover that case.
function okHttpConstructor(apk) {
  try {
    return run(
      'apkanalyzer',
      ['dex', 'code', '--class', 'okhttp3.OkHttpClient', '--method', OKHTTP_CONSTRUCTOR, apk],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    );
  } catch {
    return undefined;
  }
}

function checkConstructor(name, variant, apk) {
  const code = okHttpConstructor(apk);
  if (variant === 'debug') {
    assert(code, `${name} debug: the OkHttp constructor is missing, the check is vacuous`);
    assert(code.includes('BKBHooks;->okHttpClientBuilder'), `${name} debug: no inserted hook call`);
    const asset = run('unzip', ['-p', apk, NATIVE_IMAGES_ASSET]);
    assert(Array.isArray(JSON.parse(asset).libraries), `${name} debug: detection asset is invalid`);
    console.log(`${name} debug: hook call and detection asset present`);
    return;
  }
  if (code === undefined) return console.log(`${name} ${variant}: OkHttp constructor renamed`);
  assert(!/BKB|dev\/bkb/i.test(code), `${name} ${variant}: BKB reference in OkHttpClient`);
  console.log(`${name} ${variant}: OkHttp constructor has no BKB reference`);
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
  const variants = FIXTURES[name].variants;
  build(root, variants);
  for (const variant of variants) {
    const apk = apkPath(root, variant);
    checkClasses(name, variant, apk);
    checkConstructor(name, variant, apk);
    if (variant === 'debug') continue;
    checkInsertedStrings(name, variant, apk);
    checkManifest(name, variant, apk);
  }
  if (SKIP_BUNDLE) console.log(`${name} release: bundle check skipped (BKB_SKIP_BUNDLE=1)`);
  else checkBundle(name, root, apkPath(root, 'release'));
  if (serial) runOnDevice(name, apkPath(root, 'release'), serial);
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FIXTURES);
for (const name of names) {
  assert(FIXTURES[name], `Unknown fixture ${name}`);
  verify(name, process.env.BKB_ANDROID_SERIAL);
}
console.log('Release no-op proof passed for ' + names.join(', ') + '.');
