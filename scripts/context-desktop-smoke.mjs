import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { navigateTo, chooseRuntime, selectedRuntime } from './desktop-navigation.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
process.env.BKB_DEVICE_DISCOVERY = '0';
process.env.BKB_WINDOW_MIN = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-context-')));
const roots = ['left', 'right'].map((name) => join(directory, name));
for (const root of roots) {
  await mkdir(root);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'same-name', dependencies: { 'react-native': '0.70.15' } }),
  );
}
let application;
const loggers = [];
try {
  let page = await launch();
  for (const root of roots) {
    await application.evaluate(({ dialog }, root) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [root] });
    }, root);
    await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  }
  await expect.poll(async () => (await snapshot(page)).projects.length).toBe(2);
  const initial = await snapshot(page);
  const left = initial.projects.find((project) => project.root === roots[0]);
  const right = initial.projects.find((project) => project.root === roots[1]);
  // A project keeps one app runtime and the newest connection replaces the older one, so the
  // saved filters of a runtime are tested across a replacement, not between two live runtimes.
  const alpha = logger(initial, left, 'Alpha');
  const gamma = logger(initial, right, 'Gamma');
  alpha.channel('redux').log('alpha event');
  gamma.log('gamma event');
  await expect.poll(async () => (await snapshot(page)).events.length).toBe(2);
  const alphaId = (await snapshot(page)).targets.find((target) => target.name === 'Alpha').id;
  await page.getByLabel('Project', { exact: true }).selectOption(left.workspaceId);
  await chooseRuntime(page, alphaId);
  await search(page).fill('alpha');
  await page.getByLabel('Log channel').selectOption('redux');
  alpha.disconnect();
  const beta = logger(initial, left, 'Beta');
  beta.log('beta event');
  await expect
    .poll(async () => (await snapshot(page)).targets.some((target) => target.name === 'Beta'))
    .toBe(true);
  const betaId = (await snapshot(page)).targets.find((target) => target.name === 'Beta').id;
  // The selection follows the live replacement of the same app, as a new scope: the filters of
  // the runtime it replaced are not inherited.
  await chooseRuntime(page, betaId);
  await expect(search(page)).toHaveValue('');
  await expect(page.getByLabel('Log channel')).toHaveValue('all');
  await search(page).fill('beta');
  await page.getByLabel('Project', { exact: true }).selectOption(right.workspaceId);
  await expect(search(page)).toHaveValue('');
  await search(page).fill('gamma');
  await page.getByLabel('Project', { exact: true }).selectOption(left.workspaceId);
  await expect(selectedRuntime(page)).toHaveAttribute('data-runtime-id', betaId);
  await expect(search(page)).toHaveValue('beta');
  await navigateTo(page, 'Native Logs');
  await search(page).fill('native-only');
  await navigateTo(page, 'Console');
  await expect(search(page)).toHaveValue('beta');
  assert.equal(
    await page.evaluate(
      () => JSON.parse(window.localStorage.getItem('bkb.presentation.v1')).workspaceId,
    ),
    left.workspaceId,
  );
  for (const logger of loggers) logger.disconnect();
  const closed = application.waitForEvent('close');
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;
  application = undefined;
  page = await launch();
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue(left.workspaceId);
  // A runtime that disappeared is never replaced by a different app, and a new runtime is
  // a new scope: the old runtime's filters are not inherited.
  await expect(selectedRuntime(page)).toHaveAttribute('data-runtime-id', 'all');
  await expect(search(page)).toHaveValue('');
  await expect(page.getByLabel('Log channel')).toHaveValue('all');
  await navigateTo(page, 'Native Logs');
  await expect(search(page)).toHaveValue('');
  await navigateTo(page, 'Console');
  await expect(search(page)).toHaveValue('');
  const restored = await snapshot(page);
  assert.equal(restored.events.length, 0);
  assert.equal(restored.registry.runtimes.length, 0);
  assert.equal(restored.nativeLogs.length, 0);
  assert.deepEqual(restored.lanPairings, []);
  await page.getByLabel('Project', { exact: true }).selectOption(right.workspaceId);
  await expect(search(page)).toHaveValue('');
  await page.getByLabel('Project', { exact: true }).selectOption(left.workspaceId);
  await simulateUnavailableContext(page, left.workspaceId);
  await expect(page.getByLabel('Device', { exact: true }).locator('option:checked')).toHaveText(
    'Unavailable device',
  );
  await page.getByRole('button', { name: 'Show device panel' }).click();
  await expect(page.getByRole('button', { name: 'Reload', exact: true })).toBeDisabled();
  await navigateTo(page, 'Native Logs');
  await expect(page.getByText('Connect an app on a device to see its native logs.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume capture', exact: true })).toBeDisabled();
  await verifyLayouts(page);
  await page.getByLabel('Project', { exact: true }).selectOption(right.workspaceId);
  await page.evaluate((id) => window.bkb.removeProject(id), right.workspaceId);
  // Removing the selected project selects the one that remains.
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue(left.workspaceId);
  assert.equal((await snapshot(page)).projects.length, 1);
  console.log(
    'Saved context passed: two same-name workspaces, target filters, restart, unavailable choices, command gates, no diagnostic/binding restoration, themes and zoom.',
  );
} finally {
  for (const logger of loggers) logger.disconnect();
  await application?.close();
  await rm(directory, { recursive: true, force: true });
}
async function launch() {
  application = await electron.launch({
    executablePath: electronPath,
    args: ['apps/desktop/dist/main.cjs'],
    env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
  });
  const page = await application.firstWindow();
  await expect.poll(async () => (await snapshot(page)).status).toBe('ready');
  return page;
}
function logger(initial, project, name) {
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: initial.endpoint },
      app: { id: 'com.example.context', name },
    },
  });
  loggers.push(logger);
  return logger;
}
function search(page) {
  return page.getByRole('searchbox', { name: 'Search logs' });
}
function snapshot(page) {
  return page.evaluate(() => window.bkb.snapshot());
}
async function simulateUnavailableContext(page, workspaceId) {
  await page.evaluate((workspaceId) => {
    const key = 'bkb.presentation.v1';
    const preferences = JSON.parse(window.localStorage.getItem(key));
    // A project has a saved context only once something beyond the project was chosen.
    let context = preferences.contexts.find((entry) => entry.workspaceId === workspaceId);
    if (!context) {
      context = { workspaceId, deviceId: 'all', targetId: 'all', metroEndpoint: 'all' };
      preferences.contexts.push(context);
    }
    context.deviceId = 'missing-device';
    context.metroEndpoint = 'http://127.0.0.1:9555';
    window.localStorage.setItem(key, JSON.stringify(preferences));
  }, workspaceId);
  await page.reload();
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
      await verifySelectGeometry(page);
      await verifyRenderedContrast(page);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
        false,
      );
      await captureWindow(application, page, `.bkb-local/evidence/context-${theme}-${width}.png`);
    }
  }
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2),
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
  );
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1),
  );
}
