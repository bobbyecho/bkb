import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
import { navigateTo } from './desktop-navigation.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const directory = await mkdtemp(join(tmpdir(), 'bkb-console-'));
const root = join(directory, 'console-app');
await mkdir(root);
await writeFile(
  join(root, 'package.json'),
  JSON.stringify({ name: 'console-app', dependencies: { 'react-native': '0.70.15' } }),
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
  await expect
    .poll(async () => (await page.evaluate(() => window.bkb.snapshot())).projects.length)
    .toBe(1);
  const snapshot = await page.evaluate(() => window.bkb.snapshot());
  logger = createLogger({
    enabled: true,
    config: {
      projectId: snapshot.projects[0].id,
      token: snapshot.projects[0].token,
      connection: { endpoint: snapshot.endpoint },
      app: { id: 'test.console', name: 'Console smoke' },
    },
  });
  logger.channel('storage').table('Storage rows', [{ key: 'theme', value: 'dark' }]);
  const span = logger.startSpan('Read storage', { key: 'theme' });
  span.end({ value: 'dark' });
  await navigateTo(page, 'Console');
  await expect(page.getByRole('button', { name: /Storage rows/ })).toBeVisible();
  await page.getByLabel('Log source').selectOption('sdk');
  await page.getByLabel('Log channel').selectOption('storage');
  await page.getByRole('button', { name: /Storage rows/ }).focus();
  await page.keyboard.press('Enter');
  // The detail shows the raw payload for every kind of event (commit 09ba060), a table included.
  await expect(page.getByLabel('Selected event', { exact: true }).locator('pre')).toContainText(
    '"key": "theme"',
  );
  await page.keyboard.press('Escape');
  await page.getByLabel('Log channel').selectOption('all');
  await page
    .getByRole('button', { name: /Read storage/ })
    .last()
    .click();
  await expect(page.getByLabel('Selected event', { exact: true }).locator('pre')).toContainText(
    '"value": "dark"',
  );
  await page.getByRole('button', { name: 'Copy logs', exact: true }).click();
  await page.keyboard.press('Escape');
  logger.log('Late event');
  await expect(page.getByRole('button', { name: /Late event/ })).toBeVisible();
  await verifyRetentionAndCopy(page, logger);
  await verifyViewOnlyClear(page, logger);
  await navigateTo(page, 'Native Logs');
  // Native logs bind by themselves; without a device the empty list says what is needed.
  await expect(page.getByText('Connect an app on a device to see its native logs.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume capture', exact: true })).toBeDisabled();
  await verifyCollectorLayout(page);
  console.log(
    'Console/Native Logs UI passed: filters, table/span, keyboard, pause, scoped Clear, native empty state and select geometry.',
  );
} finally {
  logger?.disconnect();
  await application.close();
  await rm(directory, { recursive: true, force: true });
}

async function verifyCollectorLayout(page) {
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
      const sizes = await page
        .locator('.logs-view *')
        .evaluateAll((elements) =>
          elements
            .filter(
              (element) =>
                element.textContent?.trim() && element.getBoundingClientRect().height > 0,
            )
            .map((element) => parseFloat(getComputedStyle(element).fontSize)),
        );
      assert(sizes.every((size) => size >= 14));
      await captureWindow(
        application,
        page,
        `.bkb-local/evidence/collectors-${theme}-${width}.png`,
      );
    }
  }
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2),
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
  );
  await captureWindow(application, page, '.bkb-local/evidence/collectors-zoom.png');
}

async function verifyRetentionAndCopy(page, logger) {
  logger.log('Credential sample', { nested: { api_key: 'retention-private-value' } });
  await expect(page.getByRole('button', { name: /Credential sample/ })).toBeVisible();
  await page.getByRole('button', { name: /Credential sample/ }).click();
  await page.getByRole('button', { name: 'Copy logs', exact: true }).click();
  const copied = await application.evaluate(({ clipboard }) => clipboard.readText());
  assert(!copied.includes('retention-private-value'));
  assert(copied.includes('[redacted]'));
  await page.keyboard.press('Escape');
}

// Clear empties the view only: the agent keeps its history and new events still appear.
async function verifyViewOnlyClear(page, logger) {
  const before = (await page.evaluate(() => window.bkb.snapshot())).events.length;
  assert(before > 0);
  await page.getByRole('button', { name: 'Clear logs', exact: true }).click();
  await expect(page.getByRole('button', { name: /Late event/ })).toHaveCount(0);
  await expect(page.getByText('No matching logs')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear logs', exact: true })).toBeDisabled();
  assert.equal((await page.evaluate(() => window.bkb.snapshot())).events.length, before);
  logger.log('After clear');
  await expect(page.getByRole('button', { name: /After clear/ })).toBeVisible();
}
