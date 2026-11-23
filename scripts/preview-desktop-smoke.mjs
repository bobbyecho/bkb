import { prepareInspectorFixture } from './inspector-fixture.mjs';
import { prepareInspectorAcceptance } from './inspector-acceptance-fixture.mjs';
import { verifyInspectorAcceptance } from './inspector-acceptance-checks.mjs';
import { verifyElementInspector } from './element-inspector-checks.mjs';
import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { selectFixture } from './probes/fixtures.mjs';
import {
  android,
  launchFixture,
  ensureInstalled,
  reversePort,
  configureDebugHost,
} from './probes/android.mjs';
import { execute, startProcess, waitFor, assertPortAvailable } from './probes/process.mjs';
import {
  pairFixture,
  cleanUpResources,
  stopOwnedProcess,
  isAppRuntime,
} from './probes/workspace.mjs';
import { fixtureInputHashes } from './native-logs-setup.mjs';
import { chooseRuntime } from './desktop-navigation.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
const ios = process.argv[2] === 'ios';
const serial = ios ? process.env.BKB_IOS_UDID : process.env.BKB_ANDROID_SERIAL;
if (!serial) throw new Error('Select BKB_IOS_UDID or BKB_ANDROID_SERIAL explicitly.');
const fixture = selectFixture(process.env.BKB_PREVIEW_FIXTURE ?? (ios ? 'rn-070' : 'expo-058'));
const nativePort = fixture.port;
if (ios || fixture.name === 'rn-070') {
  fixture.port = 18088;
  fixture.metroArgs[fixture.metroArgs.indexOf('--port') + 1] = String(fixture.port);
}
const directory = resolve(
  '.bkb-local/evidence/preview',
  ios ? 'ios' : 'android',
  String(Date.now()),
);
await mkdir(directory, { recursive: true });
const originalInputs = await fixtureInputHashes(fixture.root);
const cleanup = [];
let application;
let metro;
let result = { passed: false };
let acceptanceFiles;
try {
  await assertPortAvailable(fixture.port);
  if (process.env.BKB_ELEMENT_INSPECTOR === '1') {
    const setup = await prepareInspectorFixture(fixture, cleanup);
    if (process.env.BKB_INSPECTOR_ACCEPTANCE === '1')
      acceptanceFiles = await prepareInspectorAcceptance(fixture, setup, cleanup);
  }
  application = await electron.launch({
    executablePath: electronPath,
    args: ['apps/desktop/dist/main.cjs'],
    env: { ...process.env, BKB_DATA_DIR: join(directory, 'state'), BKB_LIVE_PREVIEW: '0' },
  });
  cleanup.push(() => application.close());
  const page = await application.firstWindow();
  const adapter = desktopAdapter(page);
  await application.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [root] });
  }, fixture.root);
  const pairing = await pairFixture(adapter, fixture, cleanup);
  const version = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
  metro = startProcess(
    join(homedir(), '.nvm/versions/node/v' + version, 'bin/node'),
    fixture.metroArgs,
    { cwd: fixture.root, env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' } },
  );
  cleanup.push(() => stopOwnedProcess(metro.child));
  await waitFor(
    () => fetch('http://127.0.0.1:' + fixture.port + '/status').then((r) => r.text()),
    (body) => body.includes('packager-status:running'),
  );
  await launchNative(pairing, cleanup);
  const ready = await waitFor(
    () => adapter.request({ type: 'snapshot' }),
    (state) => state.targets.some(isAppRuntime),
    60000,
  );
  const target = ready.targets.find(isAppRuntime);
  const discovered = await page.evaluate(() => window.bkb.refreshDevices());
  assert(
    discovered.devices.some((device) => device.id === (ios ? 'ios:' : 'android:') + serial),
    'Selected device not discovered: ' + JSON.stringify(discovered.notices),
  );
  await page
    .getByLabel('Device', { exact: true })
    .selectOption((ios ? 'ios:' : 'android:') + serial);
  await chooseRuntime(page, target.id);
  // The panel is a header toggle now; BKB verifies the app process by itself.
  const panelToggle = page.getByRole('button', { name: 'Show device panel', exact: true });
  if (await panelToggle.isVisible()) await panelToggle.click();
  await expect(page.getByRole('region', { name: 'Device preview' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start preview', exact: true })).toBeVisible({
    timeout: 20000,
  });
  const dimensions = await verifyCapture(page);
  await verifyLayouts(page);
  const inspector = acceptanceFiles
    ? await verifyInspectorAcceptance(
        page,
        fixture,
        serial,
        directory,
        ios,
        dimensions,
        acceptanceFiles,
        target,
      )
    : process.env.BKB_ELEMENT_INSPECTOR === '1'
      ? await verifyElementInspector(page, fixture, serial, directory, application, ios)
      : undefined;
  if (!acceptanceFiles) await verifyLifecycle(page, target);
  result = {
    passed: true,
    platform: ios ? 'ios-simulator' : 'android-emulator',
    fixture: fixture.name,
    serial,
    sdkChallengeVerified: true,
    dimensions,
    previewLifecycle: true,
    screenshots: true,
    ...(inspector ? { inspector } : {}),
  };
} catch (error) {
  if (application) {
    const page = await application.firstWindow();
    await captureWindow(application, page, join(directory, 'failure.png')).catch(() => undefined);
    await writeFile(
      join(directory, 'failure.txt'),
      await page
        .locator('body')
        .innerText()
        .catch(() => 'Unavailable'),
    );
  }
  result = { passed: false, error: error.message };
  throw error;
} finally {
  await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Not started');
  await cleanUpResources(cleanup);
  const restoredInputs = await fixtureInputHashes(fixture.root);
  result = {
    ...result,
    originalInputs,
    restoredInputs,
    configurationRestored: JSON.stringify(originalInputs) === JSON.stringify(restoredInputs),
  };
  await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
  console.log('Preview evidence: ' + directory);
  assert(result.configurationRestored);
}
function desktopAdapter(page) {
  return {
    request: (command) =>
      page.evaluate(async (command) => {
        switch (command.type) {
          case 'snapshot':
            return window.bkb.snapshot();
          case 'add-project':
            return window.bkb.addProject();
          default:
            throw new Error('Unsupported desktop probe command.');
        }
      }, command),
  };
}
async function launchNative(pairing, cleanup) {
  if (ios) {
    cleanup.push(() => {
      const processes = execute('xcrun', ['simctl', 'spawn', serial, 'launchctl', 'list']);
      if (processes.includes('UIKitApplication:' + fixture.appId + '['))
        execute('xcrun', ['simctl', 'terminate', serial, fixture.appId]);
    });
    execute('xcrun', [
      'simctl',
      'launch',
      '--terminate-running-process',
      serial,
      fixture.appId,
      '-RCT_jsLocation',
      '127.0.0.1:' + fixture.port,
    ]);
    return;
  }
  const adb = android(serial);
  reversePort(adb, pairing.sdkPort, pairing.sdkPort, cleanup);
  reversePort(adb, nativePort, fixture.port, cleanup);
  if (nativePort !== fixture.port) reversePort(adb, fixture.port, fixture.port, cleanup);
  await ensureInstalled(serial, fixture);
  if (nativePort !== fixture.port && !fixture.expo)
    configureDebugHost(adb, fixture.appId, fixture.port, cleanup);
  cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
  launchFixture(serial, fixture);
}
async function verifyCapture(page) {
  await page.getByRole('button', { name: 'Start preview', exact: true }).click();
  const screen = page.getByRole('img', { name: 'Captured device screen', exact: true });
  await expect(screen).toBeVisible({ timeout: 20000 });
  await expect.poll(() => screen.evaluate((image) => image.naturalWidth)).toBeGreaterThan(100);
  const dimensions = await screen.evaluate((image) => ({
    width: image.naturalWidth,
    height: image.naturalHeight,
  }));
  await expect
    .poll(
      async () => {
        const caption = await page.locator('.preview-frame figcaption').textContent();
        return Number(/Frame (\d+)/.exec(caption)?.[1] ?? 0);
      },
      { timeout: 20000 },
    )
    .toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: 'Pause preview', exact: true }).click();
  await expect(page.getByText(/^Paused\./)).toBeVisible();
  const paused = await screen.getAttribute('src');
  await page.waitForTimeout(1200);
  assert.equal(await screen.getAttribute('src'), paused);
  await page.getByRole('button', { name: 'Resume preview', exact: true }).click();
  await expect(screen).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Stop preview', exact: true }).click();
  await expect(screen).toHaveCount(0);
  await page.getByRole('button', { name: 'Start preview', exact: true }).click();
  await expect(screen).toBeVisible({ timeout: 20000 });
  return dimensions;
}
async function verifyLayouts(page) {
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [1440, 960]) {
      await application.evaluate(
        ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 900),
        width,
      );
      await page
        .getByRole('img', { name: 'Captured device screen', exact: true })
        .scrollIntoViewIfNeeded();
      await verifySelectGeometry(page);
      await verifyRenderedContrast(page);
      await captureWindow(application, page, join(directory, theme + '-' + width + '.png'));
    }
  }
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2),
  );
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1),
  );
}
async function verifyLifecycle(page, target) {
  const request = {
    workspaceId: target.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    deviceId: (ios ? 'ios:' : 'android:') + serial,
    bindingId: (await page.evaluate(() => window.bkb.snapshot())).targets.find(
      (entry) => entry.id === target.id,
    ).binding.id,
  };
  const discovered = await page.evaluate(() => window.bkb.refreshDevices());
  assert(
    discovered.devices.some((device) => device.id === (ios ? 'ios:' : 'android:') + serial),
    'Selected device not discovered: ' + JSON.stringify(discovered.notices),
  );
  await page.getByLabel('Device', { exact: true }).selectOption('all');
  await expect(page.getByRole('img', { name: 'Captured device screen', exact: true })).toHaveCount(
    0,
  );
  const id = await page.evaluate((request) => window.bkb.startPreview(request), request);
  await page.reload();
  await expect(page.getByLabel('Device', { exact: true })).toBeVisible();
  await assert.rejects(
    page.evaluate((id) => window.bkb.previewFrame(id), id),
    /stopped/,
  );
  if (ios) execute('xcrun', ['simctl', 'terminate', serial, fixture.appId]);
  else android(serial)(['shell', 'am', 'force-stop', fixture.appId]);
  const next = await page
    .evaluate((request) => window.bkb.startPreview(request), request)
    .catch(() => null);
  if (next)
    await assert.rejects(
      page.evaluate((id) => window.bkb.previewFrame(id), next),
      /changed|verified/,
    );
}
