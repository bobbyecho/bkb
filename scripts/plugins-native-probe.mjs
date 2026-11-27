import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import {
  android,
  configureDebugHost,
  ensureInstalled,
  launchFixture,
  pressButton,
  reversePort,
} from './probes/android.mjs';
import { assertPortAvailable, startProcess, waitFor } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { reloadFixture } from './probes/reload.mjs';
import { checksumFile } from './probes/evidence.mjs';

// The Zustand and React Query plugins in a real app on an Android device: the Babel plugin wraps
// the scenario's store and client, the SDK reports them to a real agent, and the agent's requests
// reach the app. Only the Expo fixture is used; its files are restored afterwards.
const fixture = selectFixture(process.argv[2] ?? 'expo-058');
// `react-query` runs only the React Query scenario, for fixtures that run no Zustand (React Native 0.62).
const queryOnly = process.argv[3] === 'react-query';
// `zustand` runs only the Zustand scenario, for a fixture that pairs zustand 4 with React Native 0.70.
const storeOnly = process.argv[3] === 'zustand';
const CAPABILITY = queryOnly ? 'queryCache' : 'stateStores';
const serial = process.env.BKB_ANDROID_SERIAL;
if (!serial) throw new Error('Select the Android test device with BKB_ANDROID_SERIAL.');
const directory = resolve('.bkb-local/evidence/plugins-native', fixture.name, String(Date.now()));
const nodeVersion = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
const node = join(homedir(), '.nvm/versions/node/v' + nodeVersion, 'bin/node');
await mkdir(directory, { recursive: true });
const cleanup = [];
const agent = startAgent(join(directory, 'state'));
cleanup.push(() => stopOwnedProcess(agent.child));
const CART = 'bkb.state-stores';
const QUERIES = 'bkb.query-cache';
const TODOS = "['todos', { page: 1 }]";

async function hashes() {
  const result = {};
  for (const name of [
    'App.js',
    'package.json',
    'package-lock.json',
    'babel.config.js',
    'app.json',
  ]) {
    try {
      result[name] = await checksumFile(join(fixture.root, name));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return result;
}

const snapshot = () => agent.request({ type: 'snapshot' });
const press = (label) => pressButton(serial, label);
const payloads = (state, channel) =>
  state.events.filter((event) => event.channel === channel).map((event) => event.payload);
const named = (state, name) => state.events.find((event) => event.name === name)?.payload;

async function appRuntime(previousRuntime) {
  const state = await waitFor(
    snapshot,
    (current) =>
      current.targets.some(
        (target) =>
          target.status === 'connected' &&
          target.capabilities?.[CAPABILITY]?.status === 'available' &&
          target.runtimeInstanceId !== previousRuntime,
      ),
    90000,
  );
  return state.targets.find(
    (target) =>
      target.status === 'connected' &&
      target.capabilities?.[CAPABILITY]?.status === 'available' &&
      target.runtimeInstanceId !== previousRuntime,
  );
}

async function checkStore(runtime) {
  press('Add item');
  press('Set token');
  press('Load later');
  const state = await waitFor(snapshot, (s) =>
    payloads(s, CART).some((p) => p.action === 'loadLater'),
  );
  const updates = payloads(state, CART);
  const add = updates.find((update) => update.action === 'addItem');
  assert.equal(add.store, 'cart', 'the store is named after its variable');
  assert(add.changes.some((change) => change.path === 'count' && change.kind === 'changed'));
  assert(add.changes.some((change) => change.path === 'items[0]' && change.kind === 'added'));
  assert(add.source?.file.endsWith('scenario.js'), 'the creating call is located');
  const token = updates.find((update) => update.action === 'setToken');
  assert.deepEqual(token.changes[0].after, { status: 'redacted' });
  const later = updates.find((update) => update.action === 'loadLater');
  assert.equal(later.duringAsyncAction, true);
  const current = await plugin(
    runtime,
    { operation: 'read-state', storeId: 'cart' },
    'stateStores',
  );
  assert.equal(current.result.outcome, 'data');
  const stateText = JSON.stringify(current.result.data);
  assert(stateText.includes('item 1'), 'the state holds the item');
  assert(!stateText.includes('addItem') && !stateText.includes('"b"'), 'no actions, no token');
  return { actions: updates.map((update) => update.action), source: add.source };
}

async function checkQueries() {
  const state = await waitFor(snapshot, (s) =>
    payloads(s, QUERIES).some(
      (p) => p.kind === 'row' && p.row.key === TODOS && p.row.status === 'fresh',
    ),
  );
  const row = payloads(state, QUERIES)
    .filter((p) => p.kind === 'row' && p.row.key === TODOS)
    .at(-1).row;
  assert.equal(row.clientId, 'queryClient');
  assert(row.source?.file.endsWith('scenario.js'), 'the client creation is located');
  press('Add todo');
  const after = await waitFor(snapshot, (s) =>
    payloads(s, QUERIES).some((p) => p.kind === 'mutation' && p.phase === 'succeeded'),
  );
  const mutation = payloads(after, QUERIES).find(
    (p) => p.kind === 'mutation' && p.phase === 'started',
  );
  assert.equal(mutation.name, "['addTodo']");
  return row;
}

function plugin(runtime, command, capability = 'queryCache') {
  return agent.request({
    type: 'plugin',
    action: {
      capability,
      workspaceId: runtime.workspaceId,
      targetId: runtime.id,
      runtimeInstanceId: runtime.runtimeInstanceId,
      command,
    },
  });
}

async function checkControl(runtime, row) {
  const target = { clientId: row.clientId, queryId: row.queryId };
  const read = await plugin(runtime, { operation: 'read-data', ...target });
  assert.equal(read.result.outcome, 'data');
  const text = JSON.stringify(read.result.data);
  assert(
    text.includes('Buy milk') && !text.includes('hunter2'),
    'data is shown without the credential',
  );
  const before = named(await snapshot(), 'plugins-fetched').fetches;
  const refetch = await plugin(runtime, { operation: 'refetch', ...target });
  assert.deepEqual(refetch.result, { outcome: 'done', fetchStarted: true });
  await waitFor(snapshot, (s) => s.events.filter((e) => e.name === 'plugins-fetched').length >= 2);
  const invalidate = await plugin(runtime, { operation: 'invalidate', ...target });
  assert.deepEqual(invalidate.result, { outcome: 'done', fetchStarted: true });
  const state = await waitFor(
    snapshot,
    (s) => s.events.filter((e) => e.name === 'plugins-fetched').length >= 3,
  );
  const actions = payloads(state, QUERIES)
    .filter((p) => p.kind === 'request')
    .map((p) => p.action);
  assert.deepEqual(actions, ['refetch', 'invalidate']);
  const refused = await plugin(runtime, {
    operation: 'refetch',
    clientId: 'queryClient',
    queryId: 'missing',
  });
  assert.equal(refused.result.outcome, 'refused');
  return { fetchesBefore: before, refetchAndInvalidate: true, dataReadable: true };
}

async function checkBurst() {
  press('Burst updates');
  const state = await waitFor(snapshot, (s) => named(s, 'plugins-burst'), 60000);
  const burst = named(state, 'plugins-burst');
  assert(burst.trackedMs < 30000, 'the burst finished');
  return { ...burst, perUpdateOverheadMs: (burst.trackedMs - burst.untrackedMs) / burst.count };
}

async function checkReload(first) {
  await reloadFixture('http://127.0.0.1:' + fixture.port, !!fixture.expo);
  const second = await appRuntime(first.runtimeInstanceId);
  const command = storeOnly
    ? { operation: 'read-state', storeId: 'cart' }
    : { operation: 'resync', clientId: 'queryClient' };
  await assert.rejects(() => plugin(first, command, CAPABILITY), /current exact runtime/);
  const reply = await plugin(second, command, CAPABILITY);
  assert.equal(reply.result.outcome, storeOnly ? 'data' : 'done');
  return { replacedRuntime: true };
}

const ALL_PLUGINS = [
  '@bkbdev/plugin-renders',
  '@bkbdev/plugin-zustand',
  '@bkbdev/plugin-react-query',
];
const QUERY_PLUGINS = ['@bkbdev/plugin-react-query'];
const STORE_PLUGINS = ['@bkbdev/plugin-zustand'];

// The fixture's Babel configuration with the listed BKB plugins, whichever shape it has.
function withPlugins(source, plugins) {
  const list = plugins.map((name) => "'" + name + "'").join(', ');
  const listed = "bkbPlugins: ['@bkbdev/plugin-renders']";
  const bare = "plugins: ['@bkbdev/core/babel']";
  const withoutSource = "['@bkbdev/core/babel', {source: false}]";
  if (source.includes(listed)) return source.replace(listed, 'bkbPlugins: [' + list + ']');
  if (source.includes(bare))
    return source.replace(bare, "plugins: [['@bkbdev/core/babel', {bkbPlugins: [" + list + ']}]]');
  if (source.includes(withoutSource))
    return source.replace(
      withoutSource,
      "['@bkbdev/core/babel', {source: false, bkbPlugins: [" + list + ']}]',
    );
  throw new Error('The fixture Babel configuration has an unexpected shape.');
}

async function run(pairing) {
  const runtime = await appRuntime();
  const mounted = named(
    await waitFor(snapshot, (s) => named(s, 'plugins-mounted')),
    'plugins-mounted',
  );
  const store = queryOnly ? null : await checkStore(runtime);
  const row = storeOnly ? null : await checkQueries();
  const control = storeOnly ? null : await checkControl(runtime, row);
  const burst = queryOnly ? null : await checkBurst();
  const reload = await checkReload(runtime);
  return {
    engine: mounted.runtime,
    fabric: mounted.fabric,
    store,
    query: row?.key,
    control,
    burst,
    reload,
    workspace: pairing.workspaceId,
  };
}

async function startMetro(pairing) {
  const adb = android(serial);
  for (const port of [pairing.sdkPort, String(fixture.port)]) reversePort(adb, port, port, cleanup);
  // A React Native app without Expo looks for Metro on the port in its debug settings.
  if (!fixture.expo) configureDebugHost(adb, fixture.appId, fixture.port, cleanup);
  const metro = startProcess(node, [...fixture.metroArgs, ...(fixture.expo ? ['--clear'] : [])], {
    cwd: fixture.root,
    env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' },
  });
  cleanup.push(() => stopOwnedProcess(metro.child));
  await waitFor(
    () => fetch('http://127.0.0.1:' + fixture.port + '/status').then((r) => r.text()),
    (text) => text.includes('packager-status:running'),
  );
  return metro;
}

async function main() {
  const originalApp = await readFile(join(fixture.root, 'App.js'));
  const originalBabel = await readFile(join(fixture.root, 'babel.config.js'));
  const before = await hashes();
  const folder = 'bkb-plugins-' + randomUUID();
  let metro;
  let result;
  try {
    await assertPortAvailable(fixture.port);
    const pairing = await pairFixture(agent, fixture, cleanup);
    await mkdir(join(fixture.root, folder));
    await writeFile(
      join(fixture.root, folder, 'scenario.js'),
      await readFile(
        queryOnly
          ? 'scripts/probes/plugins-query-scenario.js'
          : storeOnly
            ? 'scripts/probes/plugins-store-scenario.js'
            : 'scripts/probes/plugins-scenario.js',
      ),
    );
    await writeFile(
      join(fixture.root, 'App.js'),
      `export {default} from './${folder}/scenario';\n`,
    );
    await writeFile(
      join(fixture.root, 'babel.config.js'),
      withPlugins(
        originalBabel.toString(),
        queryOnly ? QUERY_PLUGINS : storeOnly ? STORE_PLUGINS : ALL_PLUGINS,
      ),
    );
    metro = await startMetro(pairing);
    await ensureInstalled(serial, fixture);
    cleanup.push(() => android(serial)(['shell', 'am', 'force-stop', fixture.appId]));
    await launchFixture(serial, fixture);
    result = await run(pairing);
  } finally {
    await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Metro did not start.');
    try {
      await cleanUpResources(cleanup);
    } finally {
      await writeFile(join(fixture.root, 'App.js'), originalApp);
      await writeFile(join(fixture.root, 'babel.config.js'), originalBabel);
      await rm(join(fixture.root, folder), { recursive: true, force: true });
      assert.deepEqual(await hashes(), before, 'fixture files were restored');
    }
  }
  await writeFile(
    join(directory, 'result.json'),
    JSON.stringify({ passed: true, fixture: fixture.name, ...result }, null, 2),
  );
  console.log(
    'Plugins native probe passed on ' +
      fixture.name +
      (queryOnly ? ' (React Query only): ' : storeOnly ? ' (Zustand only): ' : ': ') +
      JSON.stringify(queryOnly ? result.control : result.burst),
  );
}

await main();
