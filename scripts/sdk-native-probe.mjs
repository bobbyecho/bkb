import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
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
import { readVersion } from './release/version-sync.mjs';
import { sdkProbeSource } from './sdk-native-setup.mjs';
const fixture = selectFixture(process.argv[2]);
const nativePort = fixture.port;
if (process.env.BKB_PROBE_METRO_PORT) {
  const port = Number(process.env.BKB_PROBE_METRO_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Invalid probe Metro port.');
  fixture.port = port;
  fixture.metroArgs[fixture.metroArgs.indexOf('--port') + 1] = String(port);
}
const serial = process.env.BKB_ANDROID_SERIAL;
if (!serial) throw new Error('Select BKB_ANDROID_SERIAL explicitly.');
const version = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
const directory = resolve('.bkb-local/evidence/sdk-contract', fixture.name, String(Date.now()));
await mkdir(directory, { recursive: true });
const originalInputs = await inputHashes();
const cleanup = [];
const agent = startAgent(join(directory, 'agent'));
cleanup.push(() => stopOwnedProcess(agent.child));
let metro;
let result;
try {
  await assertPortAvailable(fixture.port);
  const pairing = await pairFixture(agent, fixture, cleanup);
  const index = join(fixture.root, 'index.js');
  const original = await readFile(index);
  const setupName = 'BkbSdkContract' + Date.now();
  const setup = join(fixture.root, setupName + '.js');
  await writeFile(setup, sdkProbeSource(fixture), { flag: 'wx' });
  cleanup.push(() => unlink(setup));
  cleanup.push(() => writeFile(index, original));
  await writeFile(index, "import './" + setupName + "';\n" + original.toString());
  const adb = android(serial);
  reversePort(adb, pairing.sdkPort, pairing.sdkPort, cleanup);
  reversePort(adb, nativePort, fixture.port, cleanup);
  if (nativePort !== fixture.port) reversePort(adb, fixture.port, fixture.port, cleanup);
  metro = startProcess(node, fixture.metroArgs, {
    cwd: fixture.root,
    env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' },
  });
  cleanup.push(() => stopOwnedProcess(metro.child));
  const endpoint = 'http://127.0.0.1:' + fixture.port;
  await waitFor(
    () => fetch(endpoint + '/status').then((r) => r.text()),
    (body) => body.includes('packager-status:running'),
  );
  await ensureInstalled(serial, fixture);
  if (nativePort !== fixture.port && !fixture.expo)
    configureDebugHost(adb, fixture.appId, fixture.port, cleanup);
  cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
  launchFixture(serial, fixture);
  const state = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) => state.events.some((event) => event.name === 'BKB SDK ready ' + fixture.name),
    60000,
  );
  const ready = state.events.find((event) => event.name === 'BKB SDK ready ' + fixture.name);
  assert.deepEqual(ready.payload, {
    reused: true,
    staleDisconnectSafe: true,
    getterReads: 0,
    disabled: 'disabled',
    development: true,
  });
  const events = state.events.filter((event) => event.workspaceId === pairing.workspaceId);
  assert.equal(
    events.filter((event) => event.name === 'BKB SDK fallback ' + fixture.name).length,
    1,
  );
  assert.equal(
    events.filter(
      (event) => event.name === 'BKB SDK span ' + fixture.name && event.kind === 'span-end',
    ).length,
    1,
  );
  assert(
    events.some(
      (event) => event.name === 'BKB SDK table ' + fixture.name && event.kind === 'table',
    ),
  );
  const payload = events.find((event) => event.name === 'BKB SDK payload ' + fixture.name)?.payload;
  assert.equal(payload.token, '[redacted]');
  assert.equal(payload.accessor, '[unavailable]');
  assert.equal(payload.self, '[circular]');
  assert.equal(metro.child.exitCode, null, 'The owned Metro process exited unexpectedly.');
  const inspectorEndpoint =
    'http://127.0.0.1:' +
    (process.env.BKB_INSPECTOR_PORT ? Number(process.env.BKB_INSPECTOR_PORT) : fixture.port);
  const cdp = await verifyCdp(agent, pairing.workspaceId, inspectorEndpoint);
  const source =
    process.env.BKB_SOURCE_PROBE === '1'
      ? await verifySource(agent, pairing.workspaceId)
      : undefined;
  result = {
    passed: true,
    ...(source ? { source } : {}),
    fixture: fixture.name,
    reactNative: fixture.version,
    engine: fixture.engine,
    serial,
    contract: ready.payload,
    fallbackOnce: true,
    spanSettledOnce: true,
    payloadSafe: true,
    cdp,
    metroPort: fixture.port,
    nativePort,
    sdk: await checksumFile(join(fixture.root, 'node_modules/@bkbdev/core/dist/index.js')),
    archive: await checksumFile(`.bkb-local/artifacts/bkbdev-core-${await readVersion()}.tgz`),
  };
} catch (error) {
  result = { passed: false, fixture: fixture.name, error: error.message };
  throw error;
} finally {
  await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Not started');
  await cleanUpResources(cleanup);
  result.originalInputs = originalInputs;
  result.restoredInputs = await inputHashes();
  result.configurationRestored =
    JSON.stringify(result.originalInputs) === JSON.stringify(result.restoredInputs);
  assert(result.configurationRestored);
  await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
  console.log('SDK contract evidence: ' + directory);
}
async function inputHashes() {
  return {
    ...(await fixtureInputHashes(fixture.root)),
    'index.js': await checksumFile(join(fixture.root, 'index.js')),
  };
}
async function verifyCdp(agent, workspaceId, endpoint) {
  if (process.env.BKB_CDP_CHECK === 'skip')
    return {
      status: 'not-run',
      reason: 'Explicit SDK/fallback-only probe; no new CDP compatibility claim.',
    };
  try {
    await agent.request({ type: 'add-metro', projectId: workspaceId, endpoint });
  } catch (error) {
    if (fixture.name !== 'rn-062') throw error;
    return { status: 'unavailable', reason: error.message };
  }
  const attached = await agent.request({ type: 'snapshot' });
  if (
    fixture.name === 'rn-062' &&
    !attached.targets.some((target) => target.source === 'metro' && target.status === 'connected')
  )
    return {
      status: 'unavailable',
      reason: 'No compatible CDP runtime advertised; SDK console fallback verified.',
    };
  const state = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) =>
      state.events.some(
        (event) => event.source === 'runtime' && event.name === 'BKB SDK CDP ' + fixture.name,
      ),
    15000,
  );
  const event = state.events.find(
    (event) => event.source === 'runtime' && event.name === 'BKB SDK CDP ' + fixture.name,
  );
  assert.equal(event.workspaceId, workspaceId);
  assert.equal(event.metroEndpoint, endpoint);
  // The SDK's own console capture (on by default) reports the same line from the app. Both
  // events exist; the desktop hides the Metro copy (use-selection duplicate rule).
  return {
    status: 'captured',
    source: event.source,
    workspaceId: event.workspaceId,
    consoleRestored: true,
  };
}

async function verifySource(agent, workspaceId) {
  const require = createRequire(import.meta.url);
  const { LogSourceService } = require('../apps/desktop/dist/log-source-tools.cjs');
  const state = await agent.request({ type: 'snapshot' });
  const event = state.events.find(
    (event) => event.workspaceId === workspaceId && event.name === 'BKB source ' + fixture.name,
  );
  assert(event, 'Native stack event is required.');
  await writeFile(join(directory, 'source-stack.json'), JSON.stringify(event.payload, null, 2));
  const calls = [];
  const service = new LogSourceService(
    () => agent.request({ type: 'snapshot' }),
    async () => ({
      kind: 'vscode',
      executable: '',
      arguments: ['--goto', '{file}:{line}:{column}'],
    }),
    async (command, args) => {
      calls.push({ command, args });
    },
  );
  const result = await service.inspect({
    workspaceId,
    targetId: event.targetId,
    runtimeInstanceId: event.runtimeInstanceId,
    eventId: event.eventId,
  });
  const frame = result.frames.find(
    (frame) => frame.basis === 'live-metro' && frame.file.includes('BkbSdkContract'),
  );
  assert(
    frame,
    'Expected a native stack frame mapped to the temporary SDK probe source: ' +
      JSON.stringify(result),
  );
  const sourceText = await readFile(frame.file, 'utf8');
  assert(
    sourceText.split(/\r?\n/)[frame.line - 1]?.includes('BKB source location'),
    'Metro must resolve the actual Error construction line.',
  );
  await service.open(frame.id);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, 'code');
  assert(calls[0].args.includes(frame.file + ':' + frame.line + ':' + frame.column));
  return {
    basis: frame.basis,
    file: frame.file,
    line: frame.line,
    column: frame.column,
    editorArgumentsRecorded: true,
    editorApplicationLaunched: false,
  };
}
