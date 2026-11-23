import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import {
  android,
  launchFixture,
  ensureInstalled,
  reversePort,
  configureDebugHost,
} from './probes/android.mjs';
import { assertPortAvailable, startProcess, waitFor } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { fixtureInputHashes } from './native-logs-setup.mjs';
import { checksumFile } from './probes/evidence.mjs';
import { networkProbeSource } from './network-native-setup.mjs';

const fixture = selectFixture(process.argv[2]);
const nativePort = fixture.port;
if (fixture.name === 'rn-070') {
  fixture.port = 18088;
  fixture.metroArgs[fixture.metroArgs.indexOf('--port') + 1] = String(fixture.port);
}
const serial = process.env.BKB_ANDROID_SERIAL;
assert(serial, 'Select BKB_ANDROID_SERIAL explicitly.');
const version = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
const nativeMode = process.env.BKB_NETWORK_MODE === 'android';
assert(
  !nativeMode || fixture.name === 'rn-070',
  'Native interceptor execution is scoped to RN 0.70.',
);
const directory = resolve(
  '.bkb-local/evidence/network',
  fixture.name,
  (nativeMode ? 'native-' : '') + Date.now(),
);
await mkdir(directory, { recursive: true });
const originalInputs = await inputHashes();
const cleanup = [];
const hits = [];
const server = createServer((request, response) => {
  hits.push(request.url);
  response.writeHead(200, { 'Content-Type': 'text/plain' });
  if (request.url === '/slow') return;
  response.end('application response');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
cleanup.push(
  () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(resolve);
    }),
);
const port = server.address().port;
const agent = startAgent(join(directory, 'agent'));
cleanup.push(() => stopOwnedProcess(agent.child));
let metro;
let result = { passed: false, fixture: fixture.name };
try {
  await assertPortAvailable(fixture.port);
  const pairing = await pairFixture(agent, fixture, cleanup);
  const index = join(fixture.root, 'index.js');
  const original = await readFile(index);
  const setupName = 'BkbNetworkContract' + Date.now();
  const setup = join(fixture.root, setupName + '.js');
  await writeFile(setup, networkProbeSource(fixture, port), { flag: 'wx' });
  cleanup.push(() => unlink(setup));
  cleanup.push(() => writeFile(index, original));
  await writeFile(index, "import './" + setupName + "';\n" + original.toString());
  const adb = android(serial);
  reversePort(adb, port, port, cleanup);
  reversePort(adb, pairing.sdkPort, pairing.sdkPort, cleanup);
  reversePort(adb, nativePort, fixture.port, cleanup);
  if (nativePort !== fixture.port) reversePort(adb, fixture.port, fixture.port, cleanup);
  metro = startProcess(node, fixture.metroArgs, {
    cwd: fixture.root,
    env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' },
  });
  cleanup.push(() => stopOwnedProcess(metro.child));
  await waitFor(
    () => fetch('http://127.0.0.1:' + fixture.port + '/status').then((r) => r.text()),
    (body) => body.includes('packager-status:running'),
  );
  await ensureInstalled(serial, fixture);
  if (nativePort !== fixture.port) configureDebugHost(adb, fixture.appId, fixture.port, cleanup);
  cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
  launchFixture(serial, fixture);
  const state = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) => state.events.some((e) => e.name === 'BKB network ready ' + fixture.name),
  );
  const ready = state.events.find((e) => e.name === 'BKB network ready ' + fixture.name);
  const contract = {
    ...ready.payload,
    events: state.events
      .filter(
        (event) =>
          event.channel === 'bkb.network' &&
          event.name === 'event' &&
          event.runtimeInstanceId === ready.runtimeInstanceId,
      )
      .map((event) => event.payload),
  };
  verify(contract);
  assert.equal(ready.workspaceId, pairing.workspaceId);
  assert.deepEqual(hits, ['/fetch?secret=hidden', '/xhr', '/reuse', '/slow']);
  result = {
    ...result,
    passed: true,
    reactNative: fixture.version,
    engine: fixture.engine,
    serial,
    contract,
    mode: nativeMode ? 'android-okhttp' : 'javascript',
    hits,
    workspaceId: pairing.workspaceId,
    sdk: await checksumFile(join(fixture.root, 'node_modules/@bkb/core/dist/network.js')),
  };
} catch (error) {
  result.error = error.message;
  throw error;
} finally {
  result.hits = hits;
  await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Not started');
  await cleanUpResources(cleanup);
  result.configurationRestored =
    JSON.stringify(originalInputs) === JSON.stringify(await inputHashes());
  await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
  assert(result.configurationRestored);
  console.log('Network evidence: ' + directory);
}
async function inputHashes() {
  return {
    ...(await fixtureInputHashes(fixture.root)),
    'index.js': await checksumFile(join(fixture.root, 'index.js')),
  };
}
function verify(contract) {
  assert.equal(contract.error, undefined);
  if (nativeMode) assert.equal(contract.coverage.apis[0].status, 'available');
  else assert.deepEqual(contract.coverage, { fetch: true, xhr: true });
  for (const key of ['fetchBody', 'xhrBody', 'reusedBody'])
    assert.equal(contract[key], 'application response');
  assert.equal(contract.cancelled, 'aborted');
  assert.equal(contract.restored, true);
  assert.equal(contract.events.length, 8);
  const starts = contract.events.filter((e) => e.phase === 'start');
  assert.equal(new Set(starts.map((e) => e.requestId)).size, 4);
  for (const start of starts) {
    const pair = contract.events.filter((e) => e.requestId === start.requestId);
    assert.equal(pair.length, 2);
    assert.equal(pair[1].outcome, start.url.endsWith('/slow') ? 'abort' : 'response');
  }
  assert.equal(starts.filter((e) => e.transport === 'fetch').length, nativeMode ? 0 : 1);
  if (nativeMode) assert(starts.every((event) => event.transport === 'android-okhttp'));
  assert(starts.every((e) => !e.url.includes('?')));
}
