import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { navigateTo, chooseRuntime } from './desktop-navigation.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const directory = await mkdtemp(join(tmpdir(), 'bkb-refresh-'));
const root = join(directory, 'refresh-app');
await mkdir(root);
await writeFile(
  join(root, 'package.json'),
  JSON.stringify({ name: 'refresh-app', dependencies: { 'react-native': '0.70.15' } }),
);
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
let logger;
let calls = 0;
const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
try {
  const page = await application.firstWindow();
  await application.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [root] });
  }, root);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  await expect
    .poll(async () => (await page.evaluate(() => window.bkb.snapshot())).projects.length)
    .toBe(1);
  const snapshot = await page.evaluate(() => window.bkb.snapshot());
  const config = {
    enabled: true,
    config: {
      projectId: snapshot.projects[0].id,
      token: snapshot.projects[0].token,
      connection: { endpoint: snapshot.endpoint },
      app: { id: 'test.refresh', name: 'Refresh runtime' },
    },
    reload: () => {
      calls++;
    },
  };
  logger = createLogger(config);
  await expect
    .poll(async () => (await page.evaluate(() => window.bkb.snapshot())).targets.length)
    .toBe(1);
  const target = (await page.evaluate(() => window.bkb.snapshot())).targets[0];
  await chooseRuntime(page, target.id);
  await page.getByRole('button', { name: 'Show device panel' }).click();
  let navigations = 0;
  page.on('framenavigated', () => {
    navigations++;
  });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect.poll(() => calls).toBe(1);
  await expect(page.getByText('Refresh requested. Select the replacement runtime.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reload', exact: true })).toBeDisabled();
  logger.disconnect();
  logger = createLogger(config);
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.bkb.snapshot())).targets.filter(
          (t) => t.capabilities?.refresh?.status === 'available',
        ).length,
    )
    .toBe(1);
  const replacement = (await page.evaluate(() => window.bkb.snapshot())).targets.find(
    (t) => t.capabilities?.refresh?.status === 'available',
  );
  await chooseRuntime(page, replacement.id);
  await navigateTo(page, 'Preferences');
  const recorder = page.getByRole('button', { name: 'Record refresh shortcut', exact: true });
  await recorder.click();
  await expect(recorder).toHaveAttribute('aria-pressed', 'true');
  await recorder.press(modifier + '+Shift+Enter');
  await expect(page.getByRole('alert')).toContainText('conflicts');
  await expect(page.getByRole('button', { name: 'Save source navigation' })).toBeDisabled();
  await recorder.click();
  await expect(recorder).toHaveAttribute('aria-pressed', 'true');
  await recorder.press(modifier + '+Shift+R');
  await page.getByRole('button', { name: 'Save source navigation' }).click();
  await expect(page.getByText('Settings saved.', { exact: true })).toBeVisible();
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.bkb.getNavigationSettings())).preferences.refreshShortcut
          .shift,
    )
    .toBe(true);
  await navigateTo(page, 'Console');
  await pressRefresh(false);
  assert.equal(calls, 1);
  await page.waitForTimeout(1600);
  await pressRefresh(true);
  await expect.poll(() => calls).toBe(2);
  assert.equal(navigations, 0);
  await checkLayouts(page);
  console.log(
    'Refresh Electron passed: button, remapping, conflict validation, saved settings, shell reload prevention, scope hints, themes and zoom.',
  );
} finally {
  logger?.disconnect();
  await application.close();
  await rm(directory, { recursive: true, force: true });
}
async function checkLayouts(page) {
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
      if (width === 1440) {
        const positions = await page.locator('.app-toolbar').evaluate((toolbar) => {
          const input = toolbar.querySelector('select').getBoundingClientRect();
          return [...toolbar.querySelectorAll(':scope > button')].map((button) => {
            const rect = button.getBoundingClientRect();
            return Math.abs(rect.bottom - input.bottom);
          });
        });
        assert(
          positions.every((offset) => offset <= 1),
          'Toolbar buttons must align with the select input row.',
        );
      }
      await verifyRenderedContrast(page);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
        false,
      );
      await captureWindow(application, page, `.bkb-local/evidence/refresh-${theme}-${width}.png`);
    }
  }
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2),
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
  );
  await captureWindow(application, page, '.bkb-local/evidence/refresh-zoom.png');
}

async function pressRefresh(shift) {
  await application.evaluate(({ BrowserWindow }, shift) => {
    const contents = BrowserWindow.getAllWindows()[0].webContents;
    const modifiers = [process.platform === 'darwin' ? 'meta' : 'control'];
    if (shift) modifiers.push('shift');
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'R', modifiers });
    contents.sendInputEvent({ type: 'keyUp', keyCode: 'R', modifiers });
  }, shift);
}
