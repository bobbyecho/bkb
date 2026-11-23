import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openSetup } from './desktop-navigation.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const directory = await mkdtemp(join(tmpdir(), 'bkb-pairing-'));
const root = join(directory, 'pairing-app');
await mkdir(root);
await writeFile(
  join(root, 'package.json'),
  JSON.stringify({ name: 'pairing-app', dependencies: { 'react-native': '0.70.15' } }),
);
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
let logger;
try {
  const page = await application.firstWindow();
  await application.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [root] });
  }, root);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  await expect.poll(async () => (await snapshot(page)).projects.length).toBe(1);
  await openSetup(page, 'LAN pairing');
  const panel = page.getByRole('region', { name: 'LAN pairing', exact: true });
  await expect(panel.getByText(/unencrypted WebSocket/)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Copy LAN setup' })).toBeDisabled();
  const initial = await snapshot(page);
  assert(initial.lanInterfaces.length, 'A private IPv4 interface is required for this probe.');
  await panel.getByRole('textbox', { name: 'Native application ID' }).fill('invalid');
  await panel.getByRole('button', { name: 'Start LAN pairing' }).click();
  await expect(page.getByText('Enter the actual native package or bundle ID.')).toBeVisible();
  await panel.getByRole('textbox', { name: 'Native application ID' }).fill('com.example.pairing');
  await panel.getByRole('button', { name: 'Start LAN pairing' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await snapshot(page)).lanPairings.length).toBe(1);
  await panel.getByRole('button', { name: 'Copy LAN setup' }).click();
  const copied = JSON.parse(await application.evaluate(({ clipboard }) => clipboard.readText()));
  assert.notEqual(copied.connection.token, initial.projects[0].token);
  logger = createLogger(copied);
  await expect.poll(() => logger.getConnectionState()).toBe('connected');
  logger.log('LAN desktop delivery');
  await expect.poll(async () => (await snapshot(page)).events.length).toBe(1);
  await panel.getByRole('button', { name: 'Replace LAN pairing' }).click();
  await expect.poll(() => logger.getConnectionState()).toBe('disconnected');
  assert.notEqual(
    (await snapshot(page)).lanPairings[0].setup.connection.token,
    copied.connection.token,
  );
  await verifyLayouts(page, panel);
  await panel.getByRole('button', { name: 'Stop LAN pairing' }).click();
  await expect.poll(async () => (await snapshot(page)).lanPairings.length).toBe(0);
  await expect(panel.getByRole('button', { name: 'Copy LAN setup' })).toBeDisabled();
  console.log(
    'LAN desktop passed: validation, keyboard start, separate token, SDK delivery, replace/revoke, stop, themes, geometry and zoom.',
  );
} finally {
  logger?.disconnect();
  await application.close();
  await rm(directory, { recursive: true, force: true });
}
async function snapshot(page) {
  return page.evaluate(() => window.bkb.snapshot());
}
async function verifyLayouts(page, panel) {
  // The first connected app moves a new project's view to Console; return to Setup.
  await openSetup(page, 'LAN pairing');
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [1440, 960]) {
      await application.evaluate(
        ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 900),
        width,
      );
      await panel.scrollIntoViewIfNeeded();
      await verifySelectGeometry(page);
      await verifyRenderedContrast(page);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
        false,
      );
      await captureWindow(application, page, `.bkb-local/evidence/pairing-${theme}-${width}.png`);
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
