import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile, rm, copyFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
const require = createRequire(import.meta.url);
const core = require('../apps/desktop/dist/assets-tools.cjs');
const worker = resolve('apps/desktop/dist/assets-analyze.cjs');
const runId = String(Date.now());
const evidence = resolve('.bkb-local/evidence/assets-s7', runId);
const names = process.argv.slice(2);
if (!names.length) names.push('rn-070', 'expo-058', 'rn-062');
assert(names.every((name) => ['rn-070', 'expo-058', 'rn-062'].includes(name)));

async function preservedFiles(root) {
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
      result[file] = core.sha256(await readFile(join(root, file)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return result;
}
async function validationSources(root, folder, changed) {
  const icons = resolve(
    'fixtures/rn-070/node_modules/react-native/Libraries/LogBox/UI/LogBoxImages',
  );
  await mkdir(join(root, folder), { recursive: true });
  await copyFile(join(icons, 'close.png'), join(root, folder, 'first.png'));
  await copyFile(join(icons, 'close.png'), join(root, folder, 'first@2x.png'));
  await copyFile(join(icons, 'close.png'), join(root, folder, 'duplicate.png'));
  await copyFile(
    resolve('fixtures/expo-058/assets/favicon.png'),
    join(root, folder, 'removed.png'),
  );
  await copyFile(
    resolve('fixtures/expo-058/assets/splash-icon.png'),
    join(root, folder, 'added.png'),
  );
  const marker = changed ? 'Changed bundle contributor '.repeat(25) : 'Baseline';
  const extra = changed ? 'added' : 'removed';
  await writeFile(
    join(root, folder, 'gate.js'),
    `console.info(${JSON.stringify(marker)}, require('./first.png'), require('./duplicate.png'), require('./${extra}.png'));\n`,
  );
}
async function buildSnapshot(project, node, output, id) {
  await mkdir(output, { recursive: true });
  const input = {
    workspaceId: project.workspaceId,
    node,
    entry: 'index.js',
    platform: 'android',
    dev: false,
  };
  const plan = await core.planBundle(project, input, output);
  console.log(project.name + ': generating ' + id);
  const outputChunks = [];
  try {
    await core.runBundleCommand(plan, new AbortController().signal, (chunk) =>
      outputChunks.push(chunk),
    );
  } finally {
    await writeFile(join(output, 'bundle.log'), Buffer.concat(outputChunks));
  }
  const manifest = await core.writeGeneratedManifest(project, input, plan, id);
  const report = await core.analyzeInWorker(
    worker,
    manifest,
    project,
    id,
    new AbortController().signal,
  );
  await writeFile(join(output, 'analysis.json'), JSON.stringify(report, null, 2));
  return report;
}
async function verifyFixture(name) {
  const root = await realpath(resolve('fixtures', name));
  const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const version = (await readFile(join(root, '.nvmrc'), 'utf8')).trim();
  const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
  const original = await readFile(join(root, 'App.js'));
  const before = await preservedFiles(root);
  const folder = 'bkb-s7-' + randomUUID();
  const project = {
    id: name,
    workspaceId: name,
    root,
    name,
    token: 'fixture',
    framework: metadata.dependencies.expo ? 'expo' : 'react-native',
    reactNativeVersion: metadata.dependencies['react-native'],
    expoVersion: metadata.dependencies.expo,
    metroEndpoints: [],
  };
  try {
    await validationSources(root, folder, false);
    await writeFile(join(root, 'App.js'), `import './${folder}/gate';\n` + original.toString());
    const baseline = await buildSnapshot(
      project,
      node,
      join(evidence, name, 'baseline'),
      'baseline',
    );
    await validationSources(root, folder, true);
    const changed = await buildSnapshot(project, node, join(evidence, name, 'changed'), 'changed');
    assert(baseline.snapshot.moduleCount > 0);
    assert(baseline.snapshot.assetCount > 0);
    assert(baseline.rows.some((row) => row.category === 'module' && row.name.includes(folder)));
    const changes = core.compareReports(changed, baseline);
    assert(changes.some((row) => row.category === 'module' && row.deltaBytes !== 0));
    assert(changes.some((row) => row.category === 'asset' && row.change === 'added'));
    assert(changes.some((row) => row.category === 'asset' && row.change === 'removed'));
    if (name !== 'expo-058') assert(baseline.snapshot.duplicateFileCount >= 2);
    const summary = {
      fixture: name,
      passed: true,
      baseline: baseline.snapshot,
      changed: changed.snapshot,
      changedEntries: changes.filter((row) => row.change !== 'unchanged').length,
    };
    await writeFile(join(evidence, name, 'result.json'), JSON.stringify(summary, null, 2));
    console.log(
      name + ': real artifact totals, modules/packages/assets and added/removed deltas passed.',
    );
  } finally {
    await writeFile(join(root, 'App.js'), original);
    await rm(join(root, folder), { recursive: true, force: true });
    assert.deepEqual(
      await preservedFiles(root),
      before,
      'Fixture configuration/source must be restored.',
    );
  }
}
await mkdir(evidence, { recursive: true });
for (const name of names) await verifyFixture(name);
console.log('S7 fixture evidence: ' + evidence);
