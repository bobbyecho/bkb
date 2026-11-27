import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import {
  android,
  ensureInstalled,
  launchFixture,
  reversePort,
  configureDebugHost,
} from './probes/android.mjs';
import { assertPortAvailable, startProcess, waitFor } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { fixtureInputHashes } from './native-logs-setup.mjs';
import { checksumFile } from './probes/evidence.mjs';
import { verifyOverlay } from './probes/renders-overlay-checks.mjs';
import { startRenderDesktop } from './probes/renders-native-desktop.mjs';
import {
  renderDeviceSettings,
  restoreRenderDeviceSettings,
} from './probes/renders-device-settings.mjs';
import { verifyRenderAcceptance } from './probes/renders-acceptance-checks.mjs';
const acceptanceMode = process.argv.includes('--acceptance');
const overlayMode = process.argv.includes('--overlay');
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
const directory = resolve(
  acceptanceMode
    ? '.bkb-local/evidence/renders-acceptance'
    : overlayMode
      ? '.bkb-local/evidence/renders-overlay'
      : '.bkb-local/evidence/renders',
  fixture.name,
  String(Date.now()),
);
await mkdir(directory, { recursive: true });
const original = await hashes();
const cleanup = [];
const deviceSettingsBefore = acceptanceMode ? renderDeviceSettings(serial) : undefined;
if (deviceSettingsBefore)
  cleanup.push(() => restoreRenderDeviceSettings(serial, deviceSettingsBefore));
let command = { id: 0, operation: 'idle' };
const server = createServer((_request, response) => {
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify(command));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
cleanup.push(
  () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(resolve);
    }),
);
const driverPort = server.address().port;
let agent, metro;
let result = { passed: false, fixture: fixture.name };
try {
  agent = acceptanceMode
    ? await startRenderDesktop(join(directory, 'agent'), cleanup)
    : startAgent(join(directory, 'agent'));
  if (!acceptanceMode) cleanup.push(() => stopOwnedProcess(agent.child));
  await assertPortAvailable(fixture.port);
  const pairing = await pairFixture(agent, fixture, cleanup);
  const index = join(fixture.root, 'index.js'),
    oldIndex = await readFile(index);
  const name = 'BkbRendersContract' + Date.now();
  const scenario = join(fixture.root, name + '.js');
  await writeFile(
    scenario,
    await readFile(
      acceptanceMode
        ? 'scripts/probes/renders-acceptance-scenario.js'
        : overlayMode
          ? 'scripts/probes/renders-overlay-scenario.js'
          : 'scripts/probes/renders-scenario.js',
    ),
    { flag: 'wx' },
  );
  cleanup.push(() => unlink(scenario));
  if (acceptanceMode) {
    const cases = join(fixture.root, name + 'Cases.js');
    await writeFile(cases, await readFile('scripts/probes/renders-acceptance-cases.js'), {
      flag: 'wx',
    });
    cleanup.push(() => unlink(cases));
    const source = await readFile(scenario, 'utf8');
    await writeFile(scenario, source.replace('./BKB_ACCEPTANCE_CASES', './' + name + 'Cases'));
  }
  const appName = fixture.expo
    ? 'main'
    : JSON.parse(await readFile(join(fixture.root, 'app.json'), 'utf8')).name;
  const register = fixture.expo
    ? "import {registerRootComponent} from 'expo';\nregisterRootComponent(Root);"
    : "import {AppRegistry} from 'react-native';\nAppRegistry.registerComponent(" +
      JSON.stringify(appName) +
      ',()=>Root);';
  cleanup.push(() => writeFile(index, oldIndex));
  await writeFile(
    index,
    "import React from 'react';\nimport {ProbeParent,configureEndpoint} from './" +
      name +
      "';\nconfigureEndpoint('http://127.0.0.1:" +
      driverPort +
      "');\nfunction Root(){return <React.StrictMode><ProbeParent/></React.StrictMode>;}\n" +
      register +
      '\n',
  );
  const adb = android(serial);
  reversePort(adb, driverPort, driverPort, cleanup);
  reversePort(adb, pairing.sdkPort, pairing.sdkPort, cleanup);
  reversePort(adb, nativePort, fixture.port, cleanup);
  if (nativePort !== fixture.port) reversePort(adb, fixture.port, fixture.port, cleanup);
  metro = startProcess(node, fixture.metroArgs, {
    cwd: fixture.root,
    env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' },
  });
  cleanup.push(() => stopOwnedProcess(metro.child));
  await waitFor(
    () => fetch('http://127.0.0.1:' + fixture.port + '/status').then((response) => response.text()),
    (body) => body.includes('packager-status:running'),
  );
  await ensureInstalled(serial, fixture);
  if (nativePort !== fixture.port) configureDebugHost(adb, fixture.appId, fixture.port, cleanup);
  cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
  launchFixture(serial, fixture);
  const ready = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) => state.events.some((event) => event.name === 'BKB renders ready'),
  );
  const session = ready.renders.find((session) => session.workspaceId === pairing.workspaceId);
  assert(session, 'Observer must register through the paired SDK hello');
  const action = async (operation, baselineId, highlight) =>
    agent.request({
      type: 'renders',
      action: {
        workspaceId: session.workspaceId,
        targetId: session.targetId,
        runtimeInstanceId: session.runtimeInstanceId,
        operation,
        ...(highlight ? { highlight } : {}),
        ...(baselineId ? { baselineId } : {}),
      },
    });
  if (acceptanceMode) {
    const proof = await verifyRenderAcceptance({
      agent,
      session,
      directory,
      serial,
      fixture,
      cleanup,
      setCommand: (operation) => {
        command = { id: command.id + 1, operation };
        return command.id;
      },
    });
    result = {
      ...result,
      ...proof,
      passed: true,
      reactNative: fixture.version,
      engine: fixture.engine,
      sdk: await checksumFile(join(fixture.root, 'node_modules/@bkbdev/core/dist/renders.js')),
    };
  } else {
    const started = await action('start', 'first');
    assert.equal(
      started.renders[0].state.status,
      'tracking',
      JSON.stringify(started.renders[0].state),
    );
    if (overlayMode) {
      const proof = await verifyOverlay({
        agent,
        action,
        directory,
        serial,
        setCommand: (operation) => {
          command = { id: command.id + 1, operation };
          return command.id;
        },
      });
      result = {
        ...result,
        ...proof,
        passed: true,
        reactNative: fixture.version,
        engine: fixture.engine,
        sdk: await checksumFile(join(fixture.root, 'node_modules/@bkbdev/core/dist/renders.js')),
      };
    } else {
      const steps = [];
      for (const operation of [
        'prop',
        'hook',
        'class',
        'reference',
        'context',
        'mount',
        'prop',
        'unmount',
      ]) {
        const before = await agent.request({ type: 'snapshot' });
        command = { id: command.id + 1, operation };
        const state = await waitFor(
          () => agent.request({ type: 'snapshot' }),
          (state) => state.events.some((event) => event.name === 'BKB render step ' + command.id),
        );
        const events = state.events
          .filter(
            (event) =>
              event.channel === 'bkb.renders' &&
              event.runtimeInstanceId === session.runtimeInstanceId &&
              !before.events.some((old) => old.eventId === event.eventId),
          )
          .map((event) => event.payload);
        steps.push({
          operation,
          events,
          invocations: state.events.find((event) => event.name === 'BKB render step ' + command.id)
            .payload.invocations,
        });
      }
      verify(steps, fixture);
      await action('reset', 'second');
      command = { id: command.id + 1, operation: 'hook' };
      const reset = await waitFor(
        () => agent.request({ type: 'snapshot' }),
        (state) => state.events.some((event) => event.name === 'BKB render step ' + command.id),
      );
      assert(
        reset.events.some(
          (event) =>
            event.channel === 'bkb.renders' &&
            event.payload.baselineId === 'second' &&
            event.payload.displayName === 'HookLeaf' &&
            event.payload.renderCount === 1,
        ),
      );
      await action('stop');
      const count = reset.events.filter((event) => event.channel === 'bkb.renders').length;
      command = { id: command.id + 1, operation: 'prop' };
      const stopped = await waitFor(
        () => agent.request({ type: 'snapshot' }),
        (state) => state.events.some((event) => event.name === 'BKB render step ' + command.id),
      );
      assert.equal(stopped.events.filter((event) => event.channel === 'bkb.renders').length, count);
      result = {
        ...result,
        passed: true,
        reactNative: fixture.version,
        engine: fixture.engine,
        react: ready.events.find((event) => event.name === 'BKB renders ready').payload.react,
        backends: started.renders[0].state.backends,
        steps,
        reset: true,
        strictMode: true,
        hookInvocationDelta: steps[1].invocations.hook - steps[0].invocations.hook,
        stop: true,
        legacySdkCommandEventGate: fixture.name === 'rn-062',
        sdk: await checksumFile(join(fixture.root, 'node_modules/@bkbdev/core/dist/renders.js')),
      };
    }
  }
} catch (error) {
  result.error = error.message;
  if (acceptanceMode && agent) await agent.capture('desktop-failure.png').catch(() => undefined);
  throw error;
} finally {
  await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Not started');
  await cleanUpResources(cleanup);
  if (deviceSettingsBefore) {
    result.deviceSettingsBefore = deviceSettingsBefore;
    result.deviceSettingsAfter = renderDeviceSettings(serial);
    result.deviceSettingsRestored =
      JSON.stringify(result.deviceSettingsAfter) === JSON.stringify(deviceSettingsBefore);
  }
  result.configurationRestored = JSON.stringify(original) === JSON.stringify(await hashes());
  await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
  assert(result.configurationRestored);
  if (deviceSettingsBefore) assert(result.deviceSettingsRestored);
  console.log('Render observer evidence: ' + directory);
}
async function hashes() {
  return {
    ...(await fixtureInputHashes(fixture.root)),
    'index.js': await checksumFile(join(fixture.root, 'index.js')),
  };
}
function verify(steps, fixture) {
  const event = (step, name) => steps[step].events.find((event) => event.displayName === name);
  assert(
    event(0, 'PropLeaf')?.changes.some(
      (change) =>
        change.category === 'props' &&
        change.field === 'value' &&
        change.before.text === '0' &&
        change.after.text === '1',
    ),
  );
  assert.equal(event(0, 'MemoLeaf'), undefined);
  assert.equal(event(0, 'ClassLeaf'), undefined);
  assert(
    event(0, 'PlainLeaf')?.causes.some(
      (cause) => cause.kind === 'parent' && cause.confidence === 'possible',
    ),
  );
  assert(event(0, 'UnknownLeaf')?.causes.some((cause) => cause.kind === 'unknown'));
  assert.equal(event(1, 'HookLeaf')?.renderCount, 1);
  assert(steps[1].invocations.hook - steps[0].invocations.hook >= 1);
  assert(
    event(1, 'HookLeaf').changes.some(
      (change) =>
        change.category === 'hooks' && change.before.text === '0' && change.after.text === '1',
    ),
  );
  assert(
    event(2, 'ClassLeaf')?.changes.some(
      (change) =>
        change.category === 'state' &&
        change.field === 'count' &&
        change.before.text === '0' &&
        change.after.text === '1',
    ),
  );
  assert(
    event(3, 'ReferenceLeaf')?.changes.some((change) => change.comparison === 'reference-only'),
  );
  assert(
    event(4, 'ContextLeaf')?.causes.some(
      (cause) => cause.kind === (fixture.name === 'rn-062' ? 'unknown' : 'context'),
    ),
  );
  assert.equal(event(5, 'DynamicLeaf')?.mountCount, 1);
  assert.equal(event(5, 'DynamicLeaf')?.renderCount, 0);
  assert.equal(event(6, 'DynamicLeaf')?.mountCount, 1);
  assert.equal(event(6, 'DynamicLeaf')?.renderCount, 1);
  assert(steps[7].events.some((event) => event.kind === 'renders.unmounted'));
  assert(
    steps[0].events.some((event) => event.source?.basis === 'babel-metadata') ||
      fixture.name === 'rn-062',
  );
}
