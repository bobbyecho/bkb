import { parse } from 'acorn';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import vm from 'node:vm';
import { readVersion } from './release/version-sync.mjs';
import { buildGradlePlugin, expectedJarVersion } from './build-gradle-plugin.mjs';

const require = createRequire(import.meta.url);

async function checkEmittedJavaScript() {
  const cjs = await readFile('packages/sdk/dist/index.cjs', 'utf8');
  const esm = await readFile('packages/sdk/dist/index.js', 'utf8');
  parse(cjs, { ecmaVersion: 2015, sourceType: 'script' });
  parse(esm, { ecmaVersion: 2015, sourceType: 'module' });
  for (const stem of [
    'register',
    'assets',
    'storage',
    'inspector',
    'network',
    'renders',
    'renders-react',
  ]) {
    parse(await readFile('packages/sdk/dist/' + stem + '.cjs', 'utf8'), {
      ecmaVersion: 2015,
      sourceType: 'script',
    });
    parse(await readFile('packages/sdk/dist/' + stem + '.js', 'utf8'), {
      ecmaVersion: 2015,
      sourceType: 'module',
    });
  }
  assert(!/require\(["'](?:electron|node:|ws|zod)/.test(cjs));
  checkDisabledRuntime(cjs, false, true);
  checkDisabledRuntime(cjs, true, false);
}
function checkDisabledRuntime(cjs, enabled, development) {
  const context = { module: { exports: {} }, __DEV__: development };
  Object.defineProperty(context, 'WebSocket', {
    get() {
      throw new Error('Disabled SDK accessed WebSocket');
    },
  });
  Object.defineProperty(context, 'console', {
    get() {
      throw new Error('Disabled SDK accessed console');
    },
  });
  vm.runInNewContext(cjs, context, { timeout: 1000 });
  const sdk = context.module.exports;
  const logger = sdk.createLogger({
    enabled,
    get inspector() {
      throw new Error('Disabled SDK read inspector configuration');
    },
    get connection() {
      throw new Error('Disabled SDK read configuration');
    },
  });
  const payload = new Proxy(
    {},
    {
      get() {
        throw new Error('Disabled SDK inspected payload');
      },
      ownKeys() {
        throw new Error('Disabled SDK enumerated payload');
      },
    },
  );
  logger.log('disabled', payload);
  logger.table('disabled', payload);
  logger.channel('disabled').startSpan('disabled', payload).fail(payload);
  assert.equal(logger.getConnectionState(), 'disabled');
  assert.equal(sdk.installConsoleCapture({ enabled, logger }).status, 'disabled');
}
async function checkDisabledIntegrations() {
  const networkContext = { module: { exports: {} }, __DEV__: false };
  vm.runInNewContext(await readFile('packages/sdk/dist/network.cjs', 'utf8'), networkContext);
  const network = networkContext.module.exports.installNetworkCapture({
    enabled: true,
    get target() {
      throw new Error('Production capture read target');
    },
    get onEvent() {
      throw new Error('Production capture read sink');
    },
  });
  assert.equal(network.status, 'disabled');
  assert.equal(
    networkContext.module.exports.installAndroidNetworkCapture({
      enabled: true,
      get bridge() {
        throw new Error('Production native capture read bridge');
      },
      get subscribe() {
        throw new Error('Production native capture read emitter');
      },
      get onEvent() {
        throw new Error('Production native capture read sink');
      },
    }).status,
    'disabled',
  );
  for (const [stem, factory] of [
    ['assets', 'createAssetRegistry'],
    ['storage', 'createStorageDiagnostics'],
    ['inspector', 'createReactNativeInspector'],
    ['renders', 'createRenderObserver'],
  ]) {
    const context = { module: { exports: {} }, __DEV__: false };
    Object.defineProperty(context, 'WebSocket', {
      get() {
        throw new Error('Production SDK opened transport');
      },
    });
    vm.runInNewContext(await readFile('packages/sdk/dist/' + stem + '.cjs', 'utf8'), context, {
      timeout: 1000,
    });
    const providers = new Proxy([], {
      get() {
        throw new Error('Production SDK inspected providers');
      },
    });
    const config = { enabled: true };
    Object.defineProperty(config, 'native', {
      get() {
        throw new Error('Production inspector read native runtime');
      },
    });
    Object.defineProperty(config, 'root', {
      get() {
        throw new Error('Production inspector read root');
      },
    });
    // Storage takes its providers first and the connection options second.
    const arguments_ = stem === 'storage' ? [providers, config] : [config, providers];
    const client = context.module.exports[factory](...arguments_);
    if (stem === 'renders') checkDisabledOverlay(context.module.exports);
    if (stem === 'inspector' || stem === 'renders') assert.equal(client.enabled, false);
    else assert.equal(client.getConnectionState(), 'disabled');
    if (stem === 'inspector' || stem === 'renders') client.dispose();
    else client.disconnect();
  }
}

function checkDisabledOverlay(sdk) {
  const overlay = sdk.createRenderOverlay({
    enabled: true,
    get observer() {
      throw new Error('Production overlay read observer');
    },
    get measure() {
      throw new Error('Production overlay read native measure');
    },
  });
  assert.equal(overlay.enabled, false);
  overlay.dispose();
}

function packPlugin(name, artifacts) {
  execFileSync(
    'pnpm',
    ['--dir', 'packages/plugins/' + name, 'pack', '--pack-destination', artifacts],
    { stdio: 'pipe' },
  );
}
// The Gradle plugin ships twice: as source for Expo (included build) and as a jar for the
// `apply from` script of React Native CLI apps. The jar is built at pack time; the packed copy
// must come from the plugin source as it is now, and every file the two routes need must be in
// the archive.
const ANDROID_PLUGIN_FILES = [
  'expo-module.config.json',
  'android/bkb-instrument.gradle',
  'android/bkb-instrument.jar',
  'android/bkb-network-gradle-plugin/build.gradle',
  'android/bkb-network-gradle-plugin/settings.gradle',
  'android/bkb-network-gradle-plugin/src/main/java/dev/bkb/instrument/BkbInstrumentationFactory.java',
  'android/src/debug/java/dev/bkb/network/BKBHooks.java',
];
async function checkPackedGradlePlugin(installed) {
  for (const file of ANDROID_PLUGIN_FILES)
    assert(
      (await readFile(join(installed, file)).catch(() => undefined)) !== undefined,
      `Packed SDK lacks ${file}`,
    );
  const expo = JSON.parse(await readFile(join(installed, 'expo-module.config.json'), 'utf8'));
  assert.equal(expo.android.name, 'bkbdev_core');
  // Without a gradlePath, Expo's autolinking drops the React Native package of a library that
  // also has an expo-module.config.json, and the native module never registers.
  assert.equal(expo.android.gradlePath, 'android');
  assert.equal(expo.android.gradlePlugins[0].sourceDir, 'android/bkb-network-gradle-plugin');
  const manifest = execFileSync(
    'unzip',
    ['-p', join(installed, 'android/bkb-instrument.jar'), 'META-INF/MANIFEST.MF'],
    { encoding: 'utf8' },
  );
  assert(
    manifest.includes(`Implementation-Version: ${await expectedJarVersion()}`),
    'The packed bkb-instrument.jar was not built from the current plugin source. Run: pnpm build',
  );
  const leftovers = (await readdir(join(installed, 'android/bkb-network-gradle-plugin'))).filter(
    (entry) => entry === 'build' || entry === '.gradle',
  );
  assert.deepEqual(leftovers, [], 'Gradle build output was packed');
}
async function checkPackedDeclarations() {
  const artifacts = resolve('.bkb-local/artifacts');
  const consumer = resolve('.bkb-local/sdk-consumer');
  const installed = join(consumer, 'node_modules/@bkbdev/core');
  await mkdir(artifacts, { recursive: true });
  await mkdir(installed, { recursive: true });
  execFileSync('pnpm', ['--dir', 'packages/sdk', 'pack', '--pack-destination', artifacts], {
    stdio: 'pipe',
  });
  // The plugins ship beside the core archive; fixtures install what they list.
  for (const plugin of ['renders', 'zustand', 'react-query', 'sqlite'])
    packPlugin(plugin, artifacts);
  execFileSync('tar', [
    '-xzf',
    join(artifacts, `bkbdev-core-${await readVersion()}.tgz`),
    '--strip-components=1',
    '-C',
    installed,
  ]);
  await checkPackedGradlePlugin(installed);
  const metadata = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
  assert.equal(metadata['react-native'], './dist/index.js');
  parse(await readFile(join(installed, metadata['react-native']), 'utf8'), {
    ecmaVersion: 2015,
    sourceType: 'module',
  });
  await writeFile(
    join(consumer, 'index.ts'),
    `import {createRenderObserver,createRenderOverlay} from '@bkbdev/core/renders';
const renders = createRenderObserver({enabled:false});
const overlay = createRenderOverlay({enabled:false,observer:renders,measure:(tag,receive)=>receive(0,0,100,100)}); overlay.configure({mode:'off',holdMs:500,intensity:1}); overlay.invalidate(); overlay.dispose(); renders.start('baseline'); renders.reset('next'); renders.stop(); renders.dispose();
import { installNetworkCapture, installAndroidNetworkCapture, createNetworkReporter } from '@bkbdev/core/network';
const network = installNetworkCapture({enabled: false, onEvent: event => { const id: string = event.requestId; void id; }}); network.dispose();
installAndroidNetworkCapture({enabled: false, bridge: undefined, subscribe: callback => () => {}, onEvent: event => {const id: string = event.requestId; void id;}}).dispose();
void createNetworkReporter;
import {createReactNativeInspector} from '@bkbdev/core/inspector';
import { createLogger, installConsoleCapture } from '@bkbdev/core';
import { createAssetRegistry } from '@bkbdev/core/assets';
import { createStorageDiagnostics, createAsyncStorageProvider } from '@bkbdev/core/storage';
const connection = {enabled: false, config: {projectId: '', token: '', app: {id: ''}}};
const storage = createStorageDiagnostics([{provider: createAsyncStorageProvider({getAllKeys: async () => [], multiGet: async () => []}), version: 'test', enumeration: 'native-all-keys'}], connection); storage.disconnect();
const registry = createAssetRegistry(connection);
registry.register([{id: 'logo', name: 'logo', type: 'png', scales: [1, 2]}]); registry.disconnect();
const inspector = createReactNativeInspector({enabled: false, root: () => null, native: () => null}); inspector.dispose();
const logger = createLogger({ enabled: false, config: { projectId: 'test', token: '', connection: { endpoint: 'ws://127.0.0.1:8347' }, app: { id: 'test' } } });
installConsoleCapture({enabled: false, logger}).dispose();
logger.channel('sqlite').log('query', { count: 1 });
logger.startSpan('load').end({ count: 1 });
`,
  );
  await writeFile(
    join(consumer, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        target: 'es2015',
        module: 'commonjs',
        moduleResolution: 'node',
        types: [],
        lib: ['es2015', 'dom'],
      },
      files: ['index.ts'],
    }),
  );
  execFileSync(
    process.execPath,
    [require.resolve('typescript-legacy/lib/tsc.js'), '-p', consumer],
    { stdio: 'inherit' },
  );
}

await buildGradlePlugin();
await checkEmittedJavaScript();
await checkDisabledIntegrations();
await checkPackedDeclarations();
console.log(
  'SDK artifact passed: ES2015 parsing, disabled-runtime isolation, packed installation, Gradle plugin jar built from source and packed, TypeScript 3.8.3 declarations. See native probe evidence for runtime verification.',
);
