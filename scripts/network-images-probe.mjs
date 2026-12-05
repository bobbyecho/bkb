// Integrated check of Network image capture on a device, without Electron (BKB-232).
// A headless agent, the fixture's Metro and an image server run on this machine; the installed
// debug APK of the chosen fixture runs on the device. Every event the agent received on the
// `bkb.network` channel is written to `events.json` for scripts/network-images-report.mjs.
//
//   BKB_ANDROID_SERIAL=<serial> node scripts/network-images-probe.mjs <rn-062|rn-070|expo-058>
//
// The fixture's debug APK must be built (and installed) from the current SDK first. The probe
// restores bkb.config.json and index.js, and removes its adb reverse rules and processes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import { android, reversePort, launchFixture } from './probes/android.mjs';
import { assertPortAvailable, startProcess, waitFor } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { networkImagesProbeSource } from './network-images-setup.mjs';

const IMAGE_PORT = 8099;
const fixture = selectFixture(process.argv[2]);
const serial = process.env.BKB_ANDROID_SERIAL;
assert(serial, 'Select BKB_ANDROID_SERIAL explicitly.');
const settleMs = Number(process.env.BKB_IMAGES_SETTLE_MS ?? 30000);
const directory = resolve('.bkb-local/evidence/network-images', fixture.name, String(Date.now()));
const cleanup = [];

async function startImageServer() {
  const server = startProcess(
    process.execPath,
    ['scripts/spikes/network-images/image-server.mjs', String(IMAGE_PORT), 'once'],
    {},
  );
  cleanup.push(() => stopOwnedProcess(server.child));
  await waitFor(
    () => fetch('http://127.0.0.1:' + IMAGE_PORT + '/count').then((r) => r.text()),
    () => true,
  );
  return server;
}

async function injectSetup() {
  const index = join(fixture.root, 'index.js');
  const original = await readFile(index);
  const name = 'BkbNetworkImages' + Date.now();
  const setup = join(fixture.root, name + '.js');
  const endpoint = 'http://127.0.0.1:' + IMAGE_PORT;
  await writeFile(setup, networkImagesProbeSource(fixture, endpoint), { flag: 'wx' });
  cleanup.push(() => unlink(setup));
  cleanup.push(() => writeFile(index, original));
  await writeFile(index, "import './" + name + "';\n" + original.toString());
}

async function enableImageScenario() {
  const filename = join(fixture.root, 'bkb.config.json');
  const config = JSON.parse(await readFile(filename, 'utf8'));
  config.imageScenario = { endpoint: 'http://127.0.0.1:' + IMAGE_PORT };
  await writeFile(filename, JSON.stringify(config, null, 2), { mode: 0o600 });
}

function startMetro() {
  const version = readFileSync(join(fixture.root, '.nvmrc'), 'utf8').trim();
  const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
  const metro = startProcess(node, fixture.metroArgs, {
    cwd: fixture.root,
    env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' },
  });
  cleanup.push(() => stopOwnedProcess(metro.child));
  return metro;
}

// Metro bundles on the first request, which can take longer than the fixture's image triggers
// wait; the SDK only forwards native events once JavaScript listens.
async function warmBundle() {
  const url = 'http://127.0.0.1:' + fixture.port + '/index.bundle?platform=android&dev=true';
  const response = await fetch(url, { signal: AbortSignal.timeout(300000) });
  const body = await response.text();
  assert(response.ok, 'Metro could not bundle the fixture: ' + body.slice(0, 500));
}

function startApp(adb) {
  adb(['shell', 'am', 'force-stop', fixture.appId]);
  // Image libraries keep a disk cache that outlives the process, and a cache hit makes no
  // request. Clearing the app data makes the loads real unless BKB_IMAGES_KEEP_DATA is set.
  if (!process.env.BKB_IMAGES_KEEP_DATA) adb(['shell', 'pm', 'clear', fixture.appId]);
  adb(['logcat', '-c']);
  cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
  if (fixture.expo) return launchFixture(serial, fixture);
  adb(['shell', 'am', 'start', '-n', fixture.appId + '/.MainActivity']);
}

async function collect(agent, ready) {
  const settled = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) => state.events.some((event) => event.name === 'BKB images ready ' + fixture.name),
    90000,
  );
  const runtime = settled.events.find(
    (event) => event.name === 'BKB images ready ' + fixture.name,
  ).runtimeInstanceId;
  await new Promise((done) => setTimeout(done, settleMs));
  const state = await agent.request({ type: 'snapshot' });
  ready.runtimeInstanceId = runtime;
  return state;
}

async function main() {
  await mkdir(directory, { recursive: true });
  const agent = startAgent(join(directory, 'agent'));
  cleanup.push(() => stopOwnedProcess(agent.child));
  await assertPortAvailable(fixture.port);
  await startImageServer();
  const pairing = await pairFixture(agent, fixture, cleanup);
  await enableImageScenario();
  await injectSetup();
  const adb = android(serial);
  for (const port of [IMAGE_PORT, pairing.sdkPort, fixture.port])
    reversePort(adb, port, port, cleanup);
  const metro = startMetro();
  await waitFor(
    () => fetch('http://127.0.0.1:' + fixture.port + '/status').then((r) => r.text()),
    (body) => body.includes('packager-status:running'),
  );
  await warmBundle();
  startApp(adb);
  const ready = {};
  const state = await collect(agent, ready);
  const logcat = adb(['logcat', '-d', '-s', 'BKB:*', 'BKBTRIGGER:*', 'ReactNativeJS:*'], {
    maxBuffer: 16 * 1024 * 1024,
  });
  await writeFile(join(directory, 'metro.log'), metro.output());
  await writeFile(join(directory, 'logcat.txt'), logcat);
  await writeFile(
    join(directory, 'events.json'),
    JSON.stringify({ fixture: fixture.name, ready, targets: state.targets, events: state.events }),
  );
  console.log('Network images evidence: ' + directory);
}

try {
  await main();
} finally {
  await cleanUpResources(cleanup);
}
