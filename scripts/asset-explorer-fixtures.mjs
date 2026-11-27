import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile, copyFile, rm, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { selectFixture } from './probes/fixtures.mjs';
import { startProcess, waitFor, assertPortAvailable } from './probes/process.mjs';
import { stopOwnedProcess } from './probes/workspace.mjs';

const require = createRequire(import.meta.url);
const {
  AssetExplorer,
  sha256,
  resolveAssetEntry,
} = require('../apps/desktop/dist/assets-tools.cjs');
const evidence = resolve('.bkb-local/evidence/asset-explorer-files', String(Date.now()));
const names = process.argv.slice(2);
if (!names.length) names.push('rn-070', 'expo-058', 'rn-062');

async function sourceHashes(root) {
  const result = {};
  for (const file of [
    'App.js',
    'package.json',
    'package-lock.json',
    'babel.config.js',
    'metro.config.js',
    'app.json',
  ]) {
    try {
      result[file] = sha256(await readFile(join(root, file)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return result;
}
async function prepareEntry(root, folder) {
  await mkdir(join(root, folder));
  for (const file of ['logo.png', 'logo@2x.png', 'unreferenced.png'])
    await copyFile(resolve('fixtures/expo-058/assets/favicon.png'), join(root, folder, file));
  const sdk = join(root, folder, 'node_modules/@bkbdev/core');
  await mkdir(join(sdk, 'assets'), { recursive: true });
  await mkdir(join(sdk, 'dist'));
  for (const file of ['package.json', 'assets/package.json', 'dist/assets.js', 'dist/assets.cjs'])
    await copyFile(resolve('packages/sdk', file), join(sdk, file));
  await writeFile(
    join(root, folder, 'entry.js'),
    "import { createAssetRegistry } from '@bkbdev/core/assets';\ncreateAssetRegistry({enabled: false});\nconsole.info(require('./logo.png'));\n",
  );
}
async function verifyInventory(explorer, name, endpoint, folder) {
  explorer.request({
    operation: 'collect',
    workspaceId: name,
    endpoint,
    entry: folder + '/entry.js',
    platform: 'android',
  });
  const state = await waitFor(
    () => Promise.resolve(explorer.request({ operation: 'state', workspaceId: name })),
    (state) => state.inventories[0]?.status !== 'loading',
    120000,
  );
  const inventory = state.inventories[0];
  assert.equal(inventory.status, 'ready', inventory.error);
  const page = explorer.request({
    operation: 'page',
    workspaceId: name,
    inventoryId: inventory.id,
    generation: inventory.generation,
    offset: 0,
  }).page;
  assert.equal(page.entries.length, 1);
  assert.equal(page.entries[0].name, 'logo.png');
  assert.deepEqual(
    page.entries[0].variants.map((variant) => variant.scale),
    [1, 2],
  );
  assert.equal(page.entries[0].width, 48);
  const bundle = await fetch(
    endpoint + '/' + folder + '/entry.bundle?platform=android&dev=true&minify=false',
  );
  assert.equal(bundle.status, 200, (await bundle.text()).slice(0, 500));
  const measured = await verifyMeasurements(explorer, name, inventory);
  return { inventory, page, measured, sdkEntryBundled: true };
}
async function verifyMeasurements(explorer, workspaceId, inventory) {
  const context = { workspaceId, inventoryId: inventory.id, generation: inventory.generation };
  explorer.request({ operation: 'measure', ...context });
  const state = await waitFor(
    () => Promise.resolve(explorer.request({ operation: 'state', workspaceId })),
    (state) => state.inventories[0]?.measurement?.status !== 'running',
    35000,
  );
  const summary = state.inventories[0];
  assert.equal(summary.measurement.status, 'ready');
  assert.equal(summary.measurement.measuredFiles, 2);
  assert.equal(summary.measurement.unavailableFiles, 0);
  assert.throws(() => explorer.request({ operation: 'page', ...context, offset: 0 }), /generation/);
  const page = explorer.request({
    operation: 'page',
    ...context,
    generation: summary.generation,
    offset: 0,
  }).page;
  const entry = page.entries[0];
  assert.equal(entry.byteBasis, 'development-files');
  for (const [variant, value] of entry.variants.entries()) {
    assert.equal(value.measurement.status, 'available');
    assert.equal(value.measurement.width, 48);
    assert.equal(value.measurement.height, 48);
    assert.equal(value.measurement.duplicateFiles, 2);
    const file = explorer.request({
      operation: 'file',
      ...context,
      generation: summary.generation,
      entryId: entry.id,
      variant,
    }).file;
    assert.equal(file.sha256, sha256(await readFile(file.path)));
    assert.equal(file.bytes, value.measurement.bytes);
  }
  return { summary, page };
}
async function verifyDefaultEntry(explorer, project) {
  const entry = await resolveAssetEntry(project);
  const collected = explorer
    .request({
      operation: 'collect',
      workspaceId: project.workspaceId,
      endpoint: project.metroEndpoints[0],
      entry,
      platform: 'android',
    })
    .inventories.at(-1);
  const state = await waitFor(
    () =>
      Promise.resolve(explorer.request({ operation: 'state', workspaceId: project.workspaceId })),
    (state) =>
      state.inventories.find((inventory) => inventory.id === collected.id)?.status !== 'loading',
    120000,
  );
  const inventory = state.inventories.find((inventory) => inventory.id === collected.id);
  assert.equal(inventory.status, 'ready', inventory.error);
  return { entry, status: inventory.status, entryCount: inventory.entryCount };
}
async function verify(name) {
  const fixture = selectFixture(name);
  const root = await realpath(fixture.root);
  const before = await sourceHashes(root);
  const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const nodeVersion = (await readFile(join(root, '.nvmrc'), 'utf8')).trim();
  const node = join(homedir(), '.nvm/versions/node/v' + nodeVersion, 'bin/node');
  const folder = 'bkb-explorer-' + randomUUID();
  const output = join(evidence, name);
  const endpoint = 'http://127.0.0.1:' + fixture.port;
  const project = {
    id: name,
    workspaceId: name,
    name,
    root,
    token: 'probe-token',
    framework: fixture.expo ? 'expo' : 'react-native',
    reactNativeVersion: fixture.version,
    metroEndpoints: [endpoint],
  };
  const explorer = new AssetExplorer(new Map([[name, project]]), new Map());
  let metro;
  let result;
  await mkdir(output, { recursive: true });
  try {
    await assertPortAvailable(fixture.port);
    await prepareEntry(root, folder);
    metro = startProcess(node, fixture.metroArgs, {
      cwd: root,
      env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1', EXPO_OFFLINE: '1' },
    });
    await waitFor(
      () => fetch(endpoint + '/status').then((response) => response.text()),
      (body) => body.includes('packager-status:running'),
    );
    const observed = await verifyInventory(explorer, name, endpoint, folder);
    const versions = {
      node: nodeVersion,
      reactNative: metadata.dependencies['react-native'],
      metro: JSON.parse(await readFile(join(root, 'node_modules/metro/package.json'), 'utf8'))
        .version,
      ...(fixture.expo ? { expo: fixture.expo } : {}),
    };
    result = {
      passed: true,
      versions,
      ...observed,
      automaticEntry: await verifyDefaultEntry(explorer, project),
      sdkSha256: sha256(await readFile('packages/sdk/dist/assets.js')),
      originalConfiguration: before,
    };
  } finally {
    explorer.close();
    if (metro) await stopOwnedProcess(metro.child);
    await writeFile(join(output, 'metro.log'), metro?.output() ?? 'Metro did not start.');
    await rm(join(root, folder), { recursive: true, force: true });
    assert.deepEqual(
      await sourceHashes(root),
      before,
      'Fixture source/configuration must be unchanged.',
    );
  }
  await writeFile(
    join(output, 'result.json'),
    JSON.stringify(
      {
        ...result,
        restoredConfiguration: await sourceHashes(root),
        capturedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  console.log(
    name + ': development graph, variants, unreferenced exclusion and SDK bundling passed.',
  );
}
for (const name of names) await verify(name);
console.log('Asset Explorer fixture evidence: ' + evidence);
