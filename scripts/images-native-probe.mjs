import { prepareAutomaticImages } from './images-automatic-setup.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import { android, emulator, launchFixture, ensureInstalled } from './probes/android.mjs';
import { assertPortAvailable, startProcess, waitFor } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { reloadFixture } from './probes/reload.mjs';
import { startImageServer } from './images-server.mjs';
import { checksumFile, describeFixture } from './probes/evidence.mjs';
import { captureNativeEvidence } from './probes/native.mjs';

const fixture = selectFixture(process.argv[2]);
const serial = process.env.BKB_ANDROID_SERIAL;
if (!serial) throw new Error('Set BKB_ANDROID_SERIAL to an explicitly selected Android device.');
const version = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
const directory = resolve('.bkb-local/evidence/images-automatic', fixture.name, String(Date.now()));
await mkdir(directory, { recursive: true });

const originalSources = await fixtureSourceHashes();
async function fixtureSourceHashes() {
  const hashes = {};
  for (const file of [
    'App.js',
    'ImageScenario.js',
    'package.json',
    'package-lock.json',
    'babel.config.js',
    'metro.config.js',
    'app.json',
  ]) {
    try {
      hashes[file] = await checksumFile(join(fixture.root, file));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return hashes;
}

async function startCaptures(agent, workspaceId, previousTarget) {
  const snapshot = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) =>
      (snapshot.images ?? []).some(
        (session) =>
          session.scope.workspaceId === workspaceId &&
          session.status === 'idle' &&
          session.scope.targetId !== previousTarget,
      ),
  );
  const sessions = snapshot.images.filter(
    (session) =>
      session.scope.workspaceId === workspaceId &&
      session.status === 'idle' &&
      session.scope.targetId !== previousTarget,
  );
  for (const session of sessions)
    await agent.request({
      type: 'images',
      action: 'start',
      targetId: session.scope.targetId,
      providerInstanceId: session.provider.providerInstanceId,
    });
  return sessions[0].scope.targetId;
}
function verifyLoads(snapshot, targetId, httpCounts) {
  const sessions = snapshot.images.filter((session) => session.scope.targetId === targetId);
  const loads = sessions.flatMap((session) => session.loads);
  const completion = snapshot.events.find(
    (event) =>
      event.name === 'images-scenario-complete' &&
      event.workspaceId === sessions[0].scope.workspaceId,
  );
  assert(completion?.payload.refObserved, 'The original native ref must reach the app.');
  assert.equal(
    completion.payload.callbacks.started,
    loads.length,
    'Instrumentation must preserve every load-start callback.',
  );
  assert(loads.some((load) => load.outcome === 'failed' && load.source.endsWith('/missing.png')));
  assert(
    loads.some((load) => load.outcome === 'incomplete' && load.reason === 'Image source changed'),
  );
  assert(
    loads.some(
      (load) => load.outcome === 'incomplete' && load.reason === 'Image instance unmounted',
    ),
  );
  assert(loads.some((load) => load.naturalSize?.width > 0 && load.naturalSize?.height > 0));
  assert(
    sessions
      .filter((session) => session.provider.providerId === 'react-native-image')
      .every((session) => session.loads.every((load) => load.loadedBytes === undefined)),
    'RN Android normalized progress must not be reported as bytes.',
  );
  assert(!JSON.stringify(sessions).includes('fixture-secret'));
  assert(sessions.every((session) => session.provider.instrumentation === 'babel-jsx'));
  assert(loads.every((load) => load.sourceLocation?.file === 'ImageScenario.js'));
  assert(loads.some((load) => load.displaySize?.width === 24 && load.pixelRatio > 0));
  assert.equal(
    httpCounts['/remote.png'],
    httpCounts['/control.png'],
    'Tracked and plain RN Image must issue the same number of image requests.',
  );
  for (let index = 0; index < 4; index++) assert.equal(httpCounts['/list/' + index + '.png'], 1);
  assert.equal(
    sessions[0].loads.filter(
      (load) => load.source.endsWith('/remote.png') && load.outcome === 'succeeded',
    ).length,
    2,
  );
  if (fixture.expo) {
    assert.equal(httpCounts['/expo.png'], httpCounts['/control-expo.png']);
    assert(
      sessions
        .find((session) => session.provider.providerId === 'expo-image')
        ?.loads.some((load) => load.cache === 'memory' || load.cache === 'disk'),
      'Repeated Expo Image should report an observed cache hit.',
    );
  }
  return { sessions, callbacks: completion.payload, httpCounts };
}
async function main() {
  const previousConfiguration = await readFile(join(fixture.root, 'bkb.config.json'));
  const cleanup = [];
  const agent = startAgent(join(directory, 'agent'));
  cleanup.push(() => stopOwnedProcess(agent.child));
  let metro;
  let result;
  try {
    await assertPortAvailable(fixture.port);
    const pairing = await pairFixture(agent, fixture, cleanup);
    const images = await startImageServer();
    cleanup.push(images.close);
    await configureImages(fixture.root, images.port);
    cleanup.push(await prepareAutomaticImages(fixture.root));
    const adb = android(serial);
    for (const port of [pairing.sdkPort, String(fixture.port), String(images.port)]) {
      adb(['reverse', '--no-rebind', 'tcp:' + port, 'tcp:' + port]);
      cleanup.push(() => adb(['reverse', '--remove', 'tcp:' + port]));
    }
    metro = startProcess(node, fixture.metroArgs, {
      cwd: fixture.root,
      env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' },
    });
    cleanup.push(() => stopOwnedProcess(metro.child));
    await waitFor(
      () =>
        fetch('http://127.0.0.1:' + fixture.port + '/status').then((response) => response.text()),
      (body) => body.includes('packager-status:running'),
    );
    const apk = await ensureInstalled(serial, fixture);
    cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
    launchFixture(serial, fixture);
    const targetId = await startCaptures(agent, pairing.workspaceId);
    const snapshot = await waitFor(
      () => agent.request({ type: 'snapshot' }),
      (snapshot) => snapshot.events.some((event) => event.name === 'images-scenario-complete'),
      30000,
    );
    await recordObservations(snapshot, images.counts);
    const verified = verifyLoads(snapshot, targetId, images.counts);
    const native = await captureNativeEvidence(serial, fixture, directory);
    await reloadFixture('http://127.0.0.1:' + fixture.port, fixture.expo);
    await verifyReloadIsolation(agent, targetId);
    result = {
      passed: true,
      fixture: fixture.name,
      reactNative: fixture.version,
      expo: fixture.expo,
      capturedAt: new Date().toISOString(),
      apk,
      native,
      ...verified,
      metadata: await imageMetadata(),
      reloadIsolated: true,
    };
  } catch (error) {
    result = { passed: false, fixture: fixture.name, error: error.message };
    throw error;
  } finally {
    await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Metro did not start.');
    await cleanUpResources(cleanup);
    emulator(serial, ['kill']);
    result.configurationRestored = (await readFile(join(fixture.root, 'bkb.config.json'))).equals(
      previousConfiguration,
    );
    assert(result.configurationRestored);
    result.originalSources = originalSources;
    result.restoredSources = await fixtureSourceHashes();
    assert.deepEqual(result.restoredSources, originalSources);
    await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
    console.log('Images native evidence: ' + directory);
  }
}
await main();

async function configureImages(root, port) {
  const configFile = join(root, 'bkb.config.json');
  const config = JSON.parse(await readFile(configFile, 'utf8'));
  await writeFile(
    configFile,
    JSON.stringify({ ...config, imageScenario: { endpoint: 'http://127.0.0.1:' + port } }),
    { mode: 0o600 },
  );
}

async function recordObservations(snapshot, httpCounts) {
  await writeFile(
    join(directory, 'observed-images.json'),
    JSON.stringify(
      {
        sessions: snapshot.images,
        callbacks: snapshot.events.filter((event) => event.channel === 'image-fixture'),
        httpCounts,
      },
      null,
      2,
    ),
  );
}

async function verifyReloadIsolation(agent, targetId) {
  const next = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) =>
      snapshot.images.some(
        (session) => session.scope.targetId !== targetId && session.status === 'idle',
      ) &&
      snapshot.images
        .filter((session) => session.scope.targetId === targetId)
        .every((session) => session.status === 'disconnected'),
  );
  assert(
    next.images
      .filter((session) => session.scope.targetId === targetId)
      .every((session) => session.status === 'disconnected'),
  );
  assert(
    next.images
      .filter((session) => session.scope.targetId !== targetId)
      .every((session) => session.loads.length === 0),
  );
}

async function imageMetadata() {
  const metadata = await describeFixture(fixture, node);
  const checksums = {};
  for (const file of ['images.js', 'images-react.js', 'images-automatic.js']) {
    checksums[file] = await checksumFile(join(fixture.root, 'node_modules/@bkb/core/dist', file));
    assert.equal(
      checksums[file],
      await checksumFile(join('packages/sdk/dist', file)),
      'Installed fixture SDK must match the current build.',
    );
  }
  return {
    ...metadata,
    imageSdk: checksums,
    imageBabel: await checksumFile(join(fixture.root, 'node_modules/@bkb/core/images/babel.cjs')),
    imageScenario: await checksumFile(join(fixture.root, 'ImageScenario.js')),
    agent: await checksumFile('apps/desktop/dist/agent.cjs'),
  };
}
