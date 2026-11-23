import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import { execute, startProcess, waitFor, assertPortAvailable } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { fixtureInputHashes } from './native-logs-setup.mjs';
import { checksumFile } from './probes/evidence.mjs';
const fixture = selectFixture('rn-070');
const serial = process.env.BKB_IOS_UDID;
if (!serial) throw new Error('Select BKB_IOS_UDID explicitly.');
const simctl = (args) => execute('xcrun', ['simctl', ...args]);
const directory = resolve('.bkb-local/evidence/simulator-binding', String(Date.now()));
await mkdir(directory, { recursive: true });
const before = await inputHashes();
const originalApp = await readFile(join(fixture.root, 'App.js'));
const cleanup = [];
const agent = startAgent(join(directory, 'agent'));
cleanup.push(() => stopOwnedProcess(agent.child));
let metro;
let result;
const marker = 'BKB Simulator native ' + Date.now();
try {
  await assertPortAvailable(fixture.port);
  const pairing = await pairFixture(agent, fixture, cleanup);
  cleanup.push(() => writeFile(join(fixture.root, 'App.js'), originalApp));
  await writeFile(
    join(fixture.root, 'App.js'),
    originalApp.toString() +
      `\nif (__DEV__) setInterval(() => global.nativeLoggingHook(${JSON.stringify(marker)}, 1), 750);\n`,
  );
  const indexFile = join(fixture.root, 'index.js');
  const originalIndex = await readFile(indexFile);
  const setupName = 'BkbSimulatorSetup' + Date.now();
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
  const version = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
  const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
  metro = startProcess(node, fixture.metroArgs, {
    cwd: fixture.root,
    env: { ...process.env, CI: 'false' },
  });
  cleanup.push(() => stopOwnedProcess(metro.child));
  await waitFor(
    () => fetch('http://127.0.0.1:' + fixture.port + '/status').then((r) => r.text()),
    (body) => body.includes('packager-status:running'),
  );
  cleanup.push(() => {
    const devices = JSON.parse(simctl(['list', 'devices', 'booted', '-j']));
    if (
      !Object.values(devices.devices)
        .flat()
        .some((device) => device.udid === serial)
    )
      return;
    try {
      simctl(['terminate', serial, fixture.appId]);
    } catch {
      /* The lifecycle test may have stopped it already. */
    }
  });
  simctl(['launch', '--terminate-running-process', serial, fixture.appId]);
  const ready = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) =>
      snapshot.targets.some((target) => target.source === 'sdk' && target.status === 'connected'),
    60000,
  );
  const target = ready.targets.find(
    (target) => target.source === 'sdk' && target.status === 'connected',
  );
  await agent.request({ type: 'refresh-devices' });
  const action = {
    type: 'native-action',
    operation: 'start',
    workspaceId: pairing.workspaceId,
    targetId: target.id,
    deviceId: 'ios:' + serial,
  };
  await agent.request(action);
  const captured = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) =>
      snapshot.events.some((event) => event.source === 'native' && event.payload.includes(marker)),
    15000,
  );
  const event = captured.events.find(
    (event) => event.source === 'native' && event.payload.includes(marker),
  );
  assert.equal(event.deviceId, 'ios:' + serial);
  assert.equal(event.channel, 'ReactNativeJS');
  assert(event.processId > 0);
  assert(
    captured.registry.runtimes.find((runtime) => runtime.targetId === target.id).native.status ===
      'verified',
  );
  assert(!captured.events.some((event) => String(event.payload).includes('BKB_BINDING_V1:')));
  await agent.request({ ...action, operation: 'stop' });
  await agent.request({ ...action, operation: 'start' });
  await agent.request({
    type: 'refresh',
    request: {
      scope: 'runtime',
      workspaceId: pairing.workspaceId,
      targetId: target.id,
      runtimeInstanceId: target.runtimeInstanceId,
    },
  });
  await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) =>
      snapshot.nativeLogs.some(
        (session) => session.targetId === target.id && session.status === 'unavailable',
      ),
    15000,
  );
  const afterReload = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) =>
      snapshot.targets.some(
        (runtime) =>
          runtime.source === 'sdk' && runtime.status === 'connected' && runtime.id !== target.id,
      ),
    30000,
  );
  const reloaded = afterReload.targets.find(
    (runtime) =>
      runtime.source === 'sdk' && runtime.status === 'connected' && runtime.id !== target.id,
  );
  await agent.request({ ...action, targetId: reloaded.id });
  const sameProcess = (await agent.request({ type: 'snapshot' })).targets.find(
    (runtime) => runtime.id === reloaded.id,
  ).binding;
  assert.equal(
    sameProcess.identity,
    captured.targets.find((runtime) => runtime.id === target.id).binding.identity,
  );
  simctl(['terminate', serial, fixture.appId]);
  await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) =>
      snapshot.nativeLogs.some(
        (session) => session.targetId === reloaded.id && session.status === 'unavailable',
      ),
    15000,
  );
  simctl(['launch', serial, fixture.appId]);
  const next = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) =>
      snapshot.targets.some(
        (runtime) =>
          runtime.source === 'sdk' &&
          runtime.status === 'connected' &&
          runtime.id !== target.id &&
          runtime.id !== reloaded.id,
      ),
    30000,
  );
  const replacement = next.targets.find(
    (runtime) =>
      runtime.source === 'sdk' &&
      runtime.status === 'connected' &&
      runtime.id !== target.id &&
      runtime.id !== reloaded.id,
  );
  await agent.request({ ...action, targetId: replacement.id });
  const rebound = await agent.request({ type: 'snapshot' });
  assert.notEqual(
    rebound.targets.find((runtime) => runtime.id === replacement.id).binding.identity,
    captured.targets.find((runtime) => runtime.id === target.id).binding.identity,
  );
  const tree = execute('orca', ['emulator', 'ax', '--device', serial, '--json']);
  await writeFile(join(directory, 'simulator-ax.json'), tree);
  execute('orca', ['emulator', 'shutdown', '--device', serial, '--json']);
  await agent.request({ type: 'refresh-devices' });
  await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (snapshot) =>
      snapshot.nativeLogs.some(
        (session) => session.targetId === replacement.id && session.status === 'unavailable',
      ),
    15000,
  );
  result = {
    passed: true,
    fixture: fixture.name,
    deviceId: serial,
    event,
    binding: captured.targets.find((runtime) => runtime.id === target.id).binding,
    simulatorDisconnectRevoked: true,
    runtimeReloadRevoked: true,
    sameNativeProcessAcrossJsReload: true,
    restartRevoked: true,
    newProcessRebound: true,
    stopStartPassed: true,
    agent: await checksumFile('apps/desktop/dist/agent.cjs'),
    helper: await checksumFile('apps/desktop/dist/darwin-process'),
  };
} catch (error) {
  result = { passed: false, error: error.message };
  throw error;
} finally {
  await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Not started');
  await cleanUpResources(cleanup);
  result.originalInputs = before;
  result.restoredInputs = await inputHashes();
  assert.deepEqual(result.restoredInputs, before);
  await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
  console.log('Simulator binding evidence: ' + directory);
}

async function inputHashes() {
  return {
    ...(await fixtureInputHashes(fixture.root)),
    'index.js': await checksumFile(join(fixture.root, 'index.js')),
  };
}
