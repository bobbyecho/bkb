import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import { android, launchFixture, ensureInstalled } from './probes/android.mjs';
import { assertPortAvailable, startProcess, waitFor } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { prepareCollectors, fixtureInputHashes } from './native-logs-setup.mjs';
import { reloadFixture } from './probes/reload.mjs';
import { checksumFile } from './probes/evidence.mjs';
const fixture = selectFixture(process.argv[2]);
const serial = process.env.BKB_ANDROID_SERIAL;
if (!serial) throw new Error('Select BKB_ANDROID_SERIAL explicitly.');
const version = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
const directory = resolve('.bkb-local/evidence/collectors', fixture.name, String(Date.now()));
await mkdir(directory, { recursive: true });
const originalInputs = await fixtureInputHashes(fixture.root);
const marker = 'BKB native collector ' + Date.now();
const cleanup = [];
const agent = startAgent(join(directory, 'agent'));
cleanup.push(() => stopOwnedProcess(agent.child));
let metro;
let result;
try {
  await assertPortAvailable(fixture.port);
  const pairing = await pairFixture(agent, fixture, cleanup);
  cleanup.push(await prepareCollectors(fixture, directory, marker));
  const adb = android(serial);
  for (const port of [pairing.sdkPort, String(fixture.port)]) {
    adb(['reverse', '--no-rebind', 'tcp:' + port, 'tcp:' + port]);
    cleanup.push(() => adb(['reverse', '--remove', 'tcp:' + port]));
  }
  metro = startProcess(node, fixture.metroArgs, {
    cwd: fixture.root,
    env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' },
  });
  cleanup.push(() => stopOwnedProcess(metro.child));
  const endpoint = 'http://127.0.0.1:' + fixture.port;
  await waitFor(
    () => fetch(endpoint + '/status').then((r) => r.text()),
    (body) => body.includes('packager-status:running'),
    60000,
  );
  await agent.request({ type: 'add-metro', projectId: pairing.workspaceId, endpoint });
  await agent.request({
    type: 'attach-metro-output',
    workspaceId: pairing.workspaceId,
    endpoint,
    file: join(directory, 'metro.jsonl'),
  });
  const response = await fetch(endpoint + '/bkb-missing-entry.bundle?platform=android&dev=true');
  assert(response.status >= 400);
  await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (s) => s.events.some((e) => e.source === 'metro' && e.level === 'error'),
  );
  await ensureInstalled(serial, fixture);
  cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
  launchFixture(serial, fixture);
  const ready = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (s) => s.targets.some((t) => t.source === 'sdk' && t.status === 'connected'),
    60000,
  );
  const target = ready.targets.find((t) => t.source === 'sdk' && t.status === 'connected');
  await agent.request({ type: 'refresh-devices' });
  await agent.request({
    type: 'native-action',
    operation: 'start',
    workspaceId: pairing.workspaceId,
    targetId: target.id,
    deviceId: 'android:' + serial,
  });
  const captured = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (s) => s.events.some((e) => e.source === 'native' && e.payload.includes(marker)),
    15000,
  );
  const event = captured.events.find((e) => e.source === 'native' && e.payload.includes(marker));
  assert.equal(event.deviceId, 'android:' + serial);
  assert(event.processId > 0);
  assert(!captured.events.some((e) => String(e.payload).includes('BKB_BINDING_V1:')));
  await writeFile(join(directory, 'captured.json'), JSON.stringify(captured, null, 2));
  if (fixture.name === 'rn-062')
    adb([
      'shell',
      'am',
      'broadcast',
      '-p',
      fixture.appId,
      '-a',
      fixture.appId + '.RELOAD_APP_ACTION',
    ]);
  else await reloadFixture(endpoint, fixture.expo);
  await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (asyncSnapshot) =>
      asyncSnapshot.nativeLogs.some((n) => n.targetId === target.id && n.status === 'unavailable'),
    15000,
  );
  result = {
    passed: true,
    fixture: fixture.name,
    event,
    bindings: captured.nativeLogs,
    metro: captured.events.filter((e) => e.source === 'metro'),
    reloadRevoked: true,
    reloadMethod:
      fixture.name === 'rn-062' ? 'package-scoped development broadcast' : 'Metro reload',
    agent: await checksumFile('apps/desktop/dist/agent.cjs'),
    sdk: await checksumFile(join(fixture.root, 'node_modules/@bkb/core/dist/index.js')),
  };
} catch (error) {
  await writeFile(
    join(directory, 'failure-snapshot.json'),
    JSON.stringify(await agent.request({ type: 'snapshot' }), null, 2),
  );
  result = { passed: false, fixture: fixture.name, error: error.message };
  throw error;
} finally {
  await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Not started');
  await cleanUpResources(cleanup);
  result.originalInputs = originalInputs;
  result.restoredInputs = await fixtureInputHashes(fixture.root);
  result.configurationRestored =
    JSON.stringify(result.originalInputs) === JSON.stringify(result.restoredInputs);
  assert(result.configurationRestored, 'Fixture inputs must be restored exactly.');
  await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
  console.log('Collector evidence: ' + directory);
}
