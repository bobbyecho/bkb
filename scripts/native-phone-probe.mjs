import assert from 'node:assert/strict';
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
import {
  verifyPhoneLifecycle,
  verifyPhoneUsb,
  verifyPhoneStop,
} from './probes/native-phone-checks.mjs';
const serial = process.env.BKB_ANDROID_SERIAL;
assert(
  serial && !serial.startsWith('emulator-'),
  'Explicitly select an authorized physical Android serial.',
);
const fixture = selectFixture('rn-070');
fixture.port = 18088;
fixture.metroArgs[fixture.metroArgs.indexOf('--port') + 1] = String(fixture.port);
const adb = android(serial),
  directory = resolve('.bkb-local/evidence/native-phone', String(Date.now()));
await mkdir(directory, { recursive: true });
const original = await fixtureInputHashes(fixture.root),
  reverseBefore = adb(['reverse', '--list']).trim();
const version = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
const installedBefore = installedPath();
const marker = 'BKB physical native ' + Date.now(),
  cleanup = [];
let metro,
  agent,
  result = { passed: false, fixture: fixture.name };
try {
  await assertPortAvailable(fixture.port);
  agent = startAgent(join(directory, 'agent'));
  cleanup.push(() => stopOwnedProcess(agent.child));
  const pairing = await pairFixture(agent, fixture, cleanup);
  await agent.request({ type: 'refresh-devices' });
  const selected = (await agent.request({ type: 'snapshot' })).devices.find(
    (device) => device.id === 'android:' + serial,
  );
  assert(
    selected?.kind === 'physical' && selected.status === 'connected',
    'Selected physical phone must be authorized.',
  );
  const device = {
    model: adb(['shell', 'getprop', 'ro.product.model']).trim(),
    manufacturer: adb(['shell', 'getprop', 'ro.product.manufacturer']).trim(),
    android: adb(['shell', 'getprop', 'ro.build.version.release']).trim(),
    api: Number(adb(['shell', 'getprop', 'ro.build.version.sdk']).trim()),
    abis: adb(['shell', 'getprop', 'ro.product.cpu.abilist']).trim().split(','),
  };
  if (installedBefore) {
    assert(
      installedBefore.startsWith('package:') && !installedBefore.includes('\n'),
      'Expected one installed fixture APK.',
    );
    const existingHash = adb(['shell', 'sha256sum', installedBefore.slice(8)])
      .trim()
      .split(/\s+/)[0];
    assert.equal(
      existingHash,
      await checksumFile(fixture.apk),
      'Existing fixture APK differs; install the matching debug fixture explicitly before running this probe.',
    );
  } else
    cleanup.push(() => {
      if (installedPath()) adb(['uninstall', fixture.appId]);
    });
  const installed = await ensureInstalled(serial, fixture);
  if (!installedBefore) adb(['shell', 'run-as', fixture.appId, 'mkdir', '-p', 'shared_prefs']);
  const appName = JSON.parse(await readFile(join(fixture.root, 'app.json'), 'utf8')).name;
  const filename = 'BkbPhysicalPhone' + Date.now(),
    scenario = join(fixture.root, filename + '.js');
  const source = (await readFile('scripts/probes/native-phone-scenario.js', 'utf8'))
    .replace('BKB_PHONE_MARKER', marker)
    .replace('BKB_PHONE_APP_NAME', appName);
  await writeFile(scenario, source, { flag: 'wx' });
  cleanup.push(() => unlink(scenario));
  const entry = join(fixture.root, 'index.js'),
    oldEntry = await readFile(entry);
  cleanup.push(() => writeFile(entry, oldEntry));
  await writeFile(entry, "import './" + filename + "';\n");
  configureDebugHost(adb, fixture.appId, fixture.port, cleanup);
  const ports = [Number(pairing.sdkPort), fixture.port];
  for (const port of ports) reversePort(adb, port, port, cleanup);
  metro = startProcess(node, fixture.metroArgs, {
    cwd: fixture.root,
    env: { ...process.env, CI: 'false' },
  });
  cleanup.push(() => stopOwnedProcess(metro.child));
  await waitFor(
    () => fetch('http://127.0.0.1:' + fixture.port + '/status').then((response) => response.text()),
    (body) => body.includes('packager-status:running'),
  );
  cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
  launchFixture(serial, fixture);
  const context = { agent, adb, serial, fixture, workspaceId: pairing.workspaceId, marker, ports };
  const lifecycle = await verifyPhoneLifecycle(context);
  const usb = await verifyPhoneUsb(context, lifecycle.target);
  const stop = await verifyPhoneStop(context, usb.target);
  result = {
    ...result,
    passed: true,
    device,
    reactNative: fixture.version,
    react: JSON.parse(await readFile(join(fixture.root, 'node_modules/react/package.json'), 'utf8'))
      .version,
    engine: fixture.engine,
    appId: fixture.appId,
    apk: installed.sha256,
    sdk: await checksumFile(join(fixture.root, 'node_modules/@bkbdev/core/dist/index.js')),
    agent: await checksumFile('apps/desktop/dist/agent.cjs'),
    lifecycle,
    usb,
    stop,
    installedForProbe: !installedBefore,
  };
} catch (error) {
  result.error = error.message;
  throw error;
} finally {
  await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Not started');
  await cleanUpResources(cleanup);
  result.configurationRestored =
    JSON.stringify(original) === JSON.stringify(await fixtureInputHashes(fixture.root));
  result.reverseMappingsRestored = adb(['reverse', '--list']).trim() === reverseBefore;
  result.installationRestored = installedBefore
    ? installedPath() === installedBefore
    : !installedPath();
  await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
  assert(
    result.configurationRestored && result.reverseMappingsRestored && result.installationRestored,
  );
  console.log('Physical Android native evidence: ' + directory);
}

function installedPath() {
  try {
    return adb(['shell', 'pm', 'path', fixture.appId]).trim();
  } catch (error) {
    if (error.status === 1 && !error.stdout?.trim() && !error.stderr?.trim()) return '';
    throw error;
  }
}
