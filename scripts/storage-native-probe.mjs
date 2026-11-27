import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import {
  android,
  emulator,
  launchFixture,
  ensureInstalled,
  reversePort,
} from './probes/android.mjs';
import { assertPortAvailable, startProcess, waitFor } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { reloadFixture } from './probes/reload.mjs';
import { checksumFile } from './probes/evidence.mjs';

const fixture = selectFixture(process.argv[2]);
const serial = process.env.BKB_ANDROID_SERIAL;
if (!serial) throw new Error('Select the Android test device with BKB_ANDROID_SERIAL.');
const directory = resolve('.bkb-local/evidence/storage-s9', fixture.name, String(Date.now()));
const nodeVersion = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
const node = join(homedir(), '.nvm/versions/node/v' + nodeVersion, 'bin/node');
await mkdir(directory, { recursive: true });
const cleanup = [];
const agent = startAgent(join(directory, 'state'));
cleanup.push(() => stopOwnedProcess(agent.child));
const request = (action) => agent.request({ type: 'storage', action });
const nextId = () => randomUUID();
async function configurationHashes() {
  const hashes = {};
  for (const name of [
    'App.js',
    'package.json',
    'package-lock.json',
    'babel.config.js',
    'metro.config.js',
    'app.json',
  ]) {
    try {
      hashes[name] = await checksumFile(join(fixture.root, name));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return hashes;
}

async function storageSession(workspaceId, previousTarget) {
  return waitFor(
    () => request({ operation: 'state', workspaceId }),
    (state) =>
      state.sessions.some(
        (session) =>
          session.provider.id === 'project-store' &&
          session.status === 'connected' &&
          session.scope.targetId !== previousTarget,
      ),
  );
}
async function readKeys(scope) {
  const keys = [];
  let cursor;
  let listingId;
  let truncated;
  do {
    const result = await request({
      operation: 'keys',
      scope,
      requestId: nextId(),
      ...(cursor ? { cursor, listingId } : {}),
    });
    assert.equal(result.data.kind, 'keys');
    keys.push(...result.data.keys);
    ({ nextCursor: cursor, listingId, truncated } = result.data);
  } while (cursor);
  return { keys, listingId, truncated };
}
async function readValues(scope, listing, labels) {
  const keys = labels.map((label) => listing.keys.find((key) => key.label.endsWith(label)));
  assert(keys.every(Boolean), 'Expected native storage keys were not listed.');
  const result = await request({
    operation: 'values',
    scope,
    requestId: nextId(),
    listingId: listing.listingId,
    keyIds: keys.map((key) => key.id),
  });
  return result.data.values;
}
function findButton(node, label) {
  if (
    node.clickable &&
    JSON.stringify(node).toLowerCase().includes(label.toLowerCase()) &&
    !(node.children ?? []).some((child) => findButton(child, label))
  )
    return node;
  for (const child of node.children ?? []) {
    const found = findButton(child, label);
    if (found) return found;
  }
}
function press(label) {
  const tree = emulator(serial, ['ax']);
  const button = findButton(tree, label);
  assert(button, label + ' button missing.');
  const bounds = button.bounds;
  const x = bounds.x ?? bounds.left;
  const y = bounds.y ?? bounds.top;
  const width = bounds.width ?? bounds.right - x;
  const height = bounds.height ?? bounds.bottom - y;
  const size = android(serial)(['shell', 'wm', 'size']);
  const dimensions = [...size.matchAll(/(\d+)x(\d+)/g)].at(-1);
  assert(dimensions);
  emulator(serial, [
    'tap',
    String((x + width / 2) / Number(dimensions[1])),
    String((y + height / 2) / Number(dimensions[2])),
  ]);
}
// The SDK opens its own AsyncStorage connection by itself; the scenario's providers (and
// the audit counters this probe reads) live on the connection that also holds project-store.
async function findSessions(state) {
  const custom = state.sessions.find((session) => session.provider.id === 'project-store');
  const native = state.sessions.find(
    (session) =>
      session.provider.id === 'async-storage' && session.scope.targetId === custom.scope.targetId,
  );
  const automatic = state.sessions.find(
    (session) =>
      session.provider.id === 'async-storage' && session.scope.targetId !== custom.scope.targetId,
  );
  assert(automatic, 'The SDK did not open its own AsyncStorage connection.');
  const automaticKeys = await readKeys(automatic.scope);
  assert(automaticKeys.keys.some((key) => key.label.endsWith('000-json')));
  return { custom, native, automaticKeys };
}
async function checkStorage(workspaceId) {
  const state = await storageSession(workspaceId);
  const { custom, native, automaticKeys } = await findSessions(state);
  const listing = await readKeys(native.scope);
  assert.equal(listing.keys.length, 1000);
  assert(listing.truncated);
  const values = await readValues(native.scope, listing, [
    '000-json',
    '001-unicode',
    '002-large',
    '004-counter',
    '005-missing',
  ]);
  assert.equal(values[1].preview.text, '日本語 🌿');
  assert(values[2].preview.truncated);
  assert.equal(values[3].preview.text, 'before');
  const secret = listing.keys.find((key) => key.redacted);
  assert(secret);
  const redacted = await request({
    operation: 'values',
    scope: native.scope,
    requestId: nextId(),
    listingId: listing.listingId,
    keyIds: [secret.id],
  });
  assert(redacted.data.values[0].preview.redacted);
  await checkCustomProvider(custom.scope);
  await assert.rejects(
    () =>
      request({
        operation: 'keys',
        scope: { ...native.scope, targetId: 'other-runtime' },
        requestId: nextId(),
      }),
    /unavailable/,
  );
  press('Mutate storage');
  await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) => snapshot.events.some((event) => event.name === 'storage-mutated'),
  );
  const changed = await readValues(native.scope, listing, ['004-counter', '005-missing']);
  assert.equal(changed[0].preview.text, 'after');
  assert.equal(changed[1].status, 'missing');
  const audit = await verifyNativeReads();
  await reloadFixture('http://127.0.0.1:' + fixture.port, !!fixture.expo);
  await storageSession(workspaceId, native.scope.targetId);
  await waitFor(
    () => request({ operation: 'state', workspaceId }),
    (state) =>
      state.sessions.every(
        (session) =>
          session.scope.targetId !== native.scope.targetId || session.status === 'disconnected',
      ),
    15000,
  );
  await assert.rejects(() => readValues(native.scope, listing, ['004-counter']), /unavailable/);
  press('Finish storage scenario');
  const finished = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) => snapshot.events.some((event) => event.name === 'storage-finished'),
  );
  const report = finished.events.find((event) => event.name === 'storage-finished').payload;
  assert(report.unchanged);
  assert.equal(report.cleanedKeys, 1005);
  return {
    automaticConnectionKeys: automaticKeys.keys.length,
    nativeValues: true,
    unicode: true,
    truncated: true,
    redacted: true,
    concurrentAppChanges: true,
    cancelled: true,
    isolated: true,
    reload: true,
    audit,
    report,
  };
}
async function verifyNativeReads() {
  press('Verify storage reads');
  const snapshot = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) => snapshot.events.some((event) => event.name === 'storage-audited'),
  );
  const audit = snapshot.events.find((event) => event.name === 'storage-audited').payload;
  assert(audit.unchanged);
  assert(audit.readCalls >= 2);
  return audit;
}
async function checkCustomProvider(scope) {
  const listing = await readKeys(scope);
  await assert.rejects(() => readValues(scope, listing, ['failure']), /could not complete/);
  const slow = request({
    operation: 'values',
    scope,
    requestId: 'cancel-slow',
    listingId: listing.listingId,
    keyIds: [listing.keys.find((key) => key.label === 'slow').id],
  });
  const cancelled = assert.rejects(slow, /cancelled/);
  await request({ operation: 'cancel', scope, requestId: 'cancel-slow' });
  await cancelled;
}
async function main() {
  const original = await readFile(join(fixture.root, 'App.js'));
  const originalHash = await checksumFile(join(fixture.root, 'App.js'));
  const before = await configurationHashes();
  const folder = 'bkb-storage-' + randomUUID();
  let metro;
  let result;
  try {
    await assertPortAvailable(fixture.port);
    const pairing = await pairFixture(agent, fixture, cleanup);
    const setupFile = join(fixture.root, 'bkb.config.json');
    const setup = JSON.parse(await readFile(setupFile, 'utf8'));
    await writeFile(
      setupFile,
      JSON.stringify({ ...setup, tags: { storageProbeId: String(Date.now()) } }),
      { mode: 0o600 },
    );
    await mkdir(join(fixture.root, folder));
    await writeFile(
      join(fixture.root, folder, 'scenario.js'),
      await readFile('scripts/probes/storage-scenario.js'),
    );
    await writeFile(
      join(fixture.root, 'App.js'),
      `export {default} from './${folder}/scenario';\n`,
    );
    const adb = android(serial);
    for (const port of [pairing.sdkPort, String(fixture.port)])
      reversePort(adb, port, port, cleanup);
    metro = startProcess(node, fixture.metroArgs, {
      cwd: fixture.root,
      env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' },
    });
    cleanup.push(() => stopOwnedProcess(metro.child));
    await waitFor(
      () =>
        fetch('http://127.0.0.1:' + fixture.port + '/status').then((response) => response.text()),
      (text) => text.includes('packager-status:running'),
    );
    await ensureInstalled(serial, fixture);
    cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
    await launchFixture(serial, fixture);
    result = await checkStorage(pairing.workspaceId);
  } finally {
    await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Metro did not start.');
    try {
      await cleanUpResources(cleanup);
    } finally {
      await writeFile(join(fixture.root, 'App.js'), original);
      await rm(join(fixture.root, folder), { recursive: true, force: true });
      assert.equal(await checksumFile(join(fixture.root, 'App.js')), originalHash);
      assert.deepEqual(await configurationHashes(), before);
    }
  }
  await recordResult(result);
}
async function recordResult(result) {
  await writeFile(
    join(directory, 'result.json'),
    JSON.stringify(
      {
        passed: true,
        fixture: fixture.name,
        platform: 'android',
        node: nodeVersion,
        asyncStorage: JSON.parse(
          await readFile(
            join(
              fixture.root,
              'node_modules/@react-native-async-storage/async-storage/package.json',
            ),
            'utf8',
          ),
        ).version,
        apkSha256: await checksumFile(fixture.apk),
        sourceRestored: true,
        configurationHashes: await configurationHashes(),
        sdkStorageSha256: await checksumFile(
          join(fixture.root, 'node_modules/@bkbdev/core/dist/storage.js'),
        ),
        scenarioSha256: await checksumFile('scripts/probes/storage-scenario.js'),
        reactNative: fixture.version,
        expo: fixture.expo,
        engine: fixture.engine,
        react: JSON.parse(
          await readFile(join(fixture.root, 'node_modules/react/package.json'), 'utf8'),
        ).version,
        device: {
          serial,
          api: android(serial)(['shell', 'getprop', 'ro.build.version.sdk']).trim(),
          abi: android(serial)(['shell', 'getprop', 'ro.product.cpu.abi']).trim(),
        },
        ...result,
      },
      null,
      2,
    ),
  );
  console.log('Storage native acceptance passed: ' + directory);
}
await main();
