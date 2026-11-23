import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import { android, launchFixture, ensureInstalled } from './probes/android.mjs';
import { assertPortAvailable, startProcess, waitFor } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { fixtureInputHashes } from './native-logs-setup.mjs';
import { checksumFile } from './probes/evidence.mjs';
const fixture = selectFixture(process.argv[2]);
const serial = process.env.BKB_ANDROID_SERIAL;
if (!serial) throw new Error('Select BKB_ANDROID_SERIAL explicitly.');
const version = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
const directory = resolve('.bkb-local/evidence/refresh', fixture.name, String(Date.now()));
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
  const indexFile = join(fixture.root, 'index.js');
  const originalIndex = await readFile(indexFile);
  const setupName = 'BkbRefreshProbe' + Date.now();
  const setupFile = join(fixture.root, setupName + '.js');
  await writeFile(
    setupFile,
    `import {DevSettings} from 'react-native';
import {createLogger} from '@bkb/core';
import configuration from './bkb.config.json';
createLogger({...configuration, enabled: __DEV__ && configuration.enabled, reload: () => DevSettings.reload()});
`,
    { flag: 'wx' },
  );
  cleanup.push(() => unlink(setupFile));
  cleanup.push(() => writeFile(indexFile, originalIndex));
  await writeFile(indexFile, "import './" + setupName + "';\n" + originalIndex.toString());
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
  );
  await ensureInstalled(serial, fixture);
  cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
  launchFixture(serial, fixture);
  const ready = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (s) => s.targets.some((t) => t.capabilities?.refresh?.status === 'available'),
    60000,
  );
  const target = ready.targets.find((t) => t.capabilities?.refresh?.status === 'available');
  const request = {
    scope: 'runtime',
    workspaceId: pairing.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
  };
  await agent.request({ type: 'refresh', request });
  const next = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (s) =>
      s.targets.some((t) => t.capabilities?.refresh?.status === 'available' && t.id !== target.id),
    30000,
  );
  await assert.rejects(agent.request({ type: 'refresh', request }));
  await agent.request({ type: 'add-metro', projectId: pairing.workspaceId, endpoint });
  await agent.request({
    type: 'refresh',
    request: { scope: 'metro', workspaceId: pairing.workspaceId, endpoint },
  });
  result = {
    passed: true,
    fixture: fixture.name,
    reactNative: fixture.version,
    runtimeBefore: target.runtimeInstanceId,
    runtimeAfter: next.targets.find(
      (t) => t.capabilities?.refresh?.status === 'available' && t.id !== target.id,
    ).runtimeInstanceId,
    targetedCallback: true,
    staleRuntimeRejected: true,
    metroBroadcastSent: true,
    broadcastClientCompletion: 'unconfirmed',
    agent: await checksumFile('apps/desktop/dist/agent.cjs'),
    sdk: await checksumFile(join(fixture.root, 'node_modules/@bkb/core/dist/index.js')),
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
  console.log('Refresh evidence: ' + directory);
}

async function inputHashes() {
  return {
    ...(await fixtureInputHashes(fixture.root)),
    'index.js': await checksumFile(join(fixture.root, 'index.js')),
  };
}
