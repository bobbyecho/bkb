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
const {
  createStorageDiagnostics,
  createAsyncStorageProvider,
} = require('../packages/sdk/dist/storage.cjs');
const directory = await mkdtemp(join(tmpdir(), 'bkb-registry-'));
const root = join(directory, 'registry-app');
await mkdir(root);
await writeFile(
  join(root, 'package.json'),
  JSON.stringify({ name: 'registry-app', dependencies: { 'react-native': '0.70.15' } }),
);
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
let logger;
let storage;
try {
  const page = await application.firstWindow();
  await application.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [root] });
  }, root);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  await expect
    .poll(async () => (await page.evaluate(() => window.bkb.snapshot())).projects.length)
    .toBe(1);
  const initial = await page.evaluate(() => window.bkb.snapshot());
  const config = {
    enabled: true,
    config: {
      projectId: initial.projects[0].id,
      token: initial.projects[0].token,
      connection: { endpoint: initial.endpoint },
      app: { id: 'com.example.registry', name: 'Registry logger' },
    },
  };
  logger = createLogger({
    ...config,
    runtimeMetadata: { platform: 'android', engine: 'hermes', workflow: 'bare' },
  });
  // Providers first, connection options second. The Storage connection is a provider runtime
  // beside the app's own one, which a project keeps alone.
  storage = createStorageDiagnostics(
    [
      {
        provider: createAsyncStorageProvider({
          getAllKeys: async () => [],
          multiGet: async () => [],
        }),
        version: 'test',
        enumeration: 'native-all-keys',
      },
    ],
    config,
  );
  await expect
    .poll(async () => (await page.evaluate(() => window.bkb.snapshot())).registry.runtimes.length)
    .toBe(2);
  // The renderer polls the agent; open Setup only once it shows both runtimes.
  await expect(page.getByText('2 runtimes', { exact: false })).toBeVisible();
  await openSetup(page, 'Connected apps');
  const runtime = page
    .locator('.runtime-connections > li')
    .filter({ has: page.getByText('Registry logger', { exact: true }) });
  await runtime.getByText('Identity and tool capabilities', { exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(runtime.getByText('Version 1', { exact: true })).toBeVisible();
  await expect(runtime.getByText(/engine: hermes/)).toBeVisible();
  const table = runtime.getByRole('table', { name: 'Runtime capabilities' });
  await expect(table.getByRole('row').filter({ hasText: 'Element inspector' })).toContainText(
    'unavailable',
  );
  await expect(table.getByRole('row').filter({ hasText: 'Console' })).toContainText('available');
  await verifyLayouts(page, runtime);
  storage.disconnect();
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.bkb.snapshot())).registry.runtimes.find(
          (runtime) =>
            runtime.targetId !== initial.targets[0]?.id &&
            runtime.capabilities.storage.cause === 'disconnected',
        ) !== undefined,
    )
    .toBe(true);
  logger.disconnect();
  await expect(table.getByRole('row').filter({ hasText: 'Console' })).toContainText('disconnected');
  console.log(
    'Identity registry desktop passed: version/metadata, unbound origins, capability table, disconnect revocation, keyboard, themes, 14px text, select alignment and zoom.',
  );
} finally {
  storage?.disconnect();
  logger?.disconnect();
  await application.close();
  await rm(directory, { recursive: true, force: true });
}
async function verifyLayouts(page, runtime) {
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [1440, 960]) {
      await application.evaluate(
        ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 900),
        width,
      );
      await runtime.getByRole('table').scrollIntoViewIfNeeded();
      await verifySelectGeometry(page);
      await verifyRenderedContrast(page);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
        false,
      );
      const sizes = await runtime
        .locator('*')
        .evaluateAll((elements) =>
          elements
            .filter(
              (element) =>
                element.textContent?.trim() && element.getBoundingClientRect().height > 0,
            )
            .map((element) => parseFloat(getComputedStyle(element).fontSize)),
        );
      assert(sizes.every((size) => size >= 14));
      await captureWindow(application, page, `.bkb-local/evidence/registry-${theme}-${width}.png`);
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
