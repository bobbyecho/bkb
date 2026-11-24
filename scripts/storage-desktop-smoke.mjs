import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { navigateTo, chooseRuntime } from './desktop-navigation.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const {
  createStorageDiagnostics,
  createAsyncStorageProvider,
} = require('../packages/sdk/dist/storage.cjs');
const evidence = resolve('.bkb-local/evidence');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-storage-desktop-')));
await mkdir(evidence, { recursive: true });
await writeFile(
  join(directory, 'package.json'),
  JSON.stringify({ name: 'storage-ui', dependencies: { 'react-native': '0.70.15' } }),
);
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
const data = new Map(Array.from({ length: 65 }, (_, index) => ['key-' + index, 'value-' + index]));
data.set('a.json', '{ "message": "native-style storage", "count": 3 }');
data.set('a.unicode', '日本語 🌿');
data.set('a.large', 'x'.repeat(9000));
data.set('auth.token', 'private-storage-value');
let client;
let reads = 0;

async function setup(page) {
  await application.evaluate(({ dialog }, directory) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] });
  }, directory);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  const snapshot = await page.evaluate(() => window.bkb.snapshot());
  const project = snapshot.projects[0];
  client = createStorageDiagnostics(
    {
      enabled: true,
      projectId: project.id,
      token: project.token,
      connection: { endpoint: snapshot.endpoint },
      app: { id: 'storage-ui', name: 'Storage UI runtime' },
    },
    [
      {
        provider: createAsyncStorageProvider({
          getAllKeys: () => Promise.resolve([...data.keys()]),
          multiGet: (keys) => {
            reads++;
            return Promise.resolve(keys.map((key) => [key, data.get(key) ?? null]));
          },
        }),
        version: 'test',
        enumeration: 'native-all-keys',
      },
    ],
  );
  await expect.poll(() => client.getConnectionState()).toBe('connected');
  const state = await page.evaluate(
    (workspaceId) => window.bkb.storage({ operation: 'state', workspaceId }),
    project.workspaceId,
  );
  // The Storage tool finds its provider connection itself; no app is selected.
  expect(state.sessions.length).toBeGreaterThan(0);
  await navigateTo(page, 'Storage');
  await expect(page.getByText('69 matching keys.', { exact: false })).toBeVisible();
  expect(reads).toBe(0);
}
async function inspectValues(page) {
  await page.getByRole('button', { name: 'Next keys', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Previous keys', exact: true })).toBeEnabled();
  await page.getByRole('searchbox', { name: 'Search storage keys' }).fill('a.json');
  await page.getByRole('button', { name: 'a.json', exact: true }).click();
  await expect(page.getByLabel('Storage value preview')).toContainText('native-style storage');
  await page.getByLabel('Value format', { exact: true }).selectOption('raw');
  await page.getByRole('button', { name: 'Copy value', exact: true }).click();
  expect(await application.evaluate(({ clipboard }) => clipboard.readText())).toBe(
    data.get('a.json'),
  );
  data.set('a.json', '{"count":4}');
  await page.getByRole('button', { name: 'Refresh value', exact: true }).click();
  await expect(page.getByLabel('Storage value preview')).toHaveText('{"count":4}');
  data.delete('a.json');
  await page.getByRole('button', { name: 'Refresh value', exact: true }).click();
  await expect(page.getByText('Key no longer exists. Refresh the key list.')).toBeVisible();
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search storage keys' }).fill('a.large');
  await page.getByRole('button', { name: 'a.large', exact: true }).click();
  await expect(page.getByText('Value preview truncated. Copy is unavailable.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy value', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search storage keys' }).fill('redacted');
  await page.getByRole('button', { name: '[redacted key] (redacted)', exact: true }).click();
  await expect(page.getByText('Sensitive value redacted. Copy is unavailable.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy value', exact: true })).toBeDisabled();
  expect(await page.locator('body').innerText()).not.toContain('private-storage-value');
}
async function layouts(page) {
  for (const theme of ['light', 'dark']) {
    await verifySelectGeometry(page);
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [1440, 960]) {
      await application.evaluate(
        ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 900),
        width,
      );
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document.documentElement.scrollWidth <= window.innerWidth &&
              document.documentElement.scrollHeight <= window.innerHeight,
          ),
        )
        .toBe(true);
      const sizes = await page
        .locator('.storage-view *')
        .evaluateAll((elements) =>
          elements
            .filter(
              (element) =>
                element.textContent?.trim() && element.getBoundingClientRect().height > 0,
            )
            .map((element) => parseFloat(getComputedStyle(element).fontSize)),
        );
      expect(sizes.every((size) => size >= 14)).toBe(true);
      await captureWindow(application, page, join(evidence, `storage-${theme}-${width}.png`));
    }
  }
  await expect(page.getByRole('button', { name: 'Back to Storage', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Storage', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '[redacted key] (redacted)', exact: true }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Refresh keys', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search storage keys' }).fill('a.unicode');
  await page.getByRole('button', { name: 'a.unicode', exact: true }).click();
  await expect(page.getByLabel('Storage value preview')).toHaveText('日本語 🌿');
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          // At 200% zoom a short viewport scrolls vertically by design; only horizontal reflow is required.
          document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await captureWindow(application, page, join(evidence, 'storage-200-percent.png'));
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1),
  );
}
try {
  const page = await application.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await setup(page);
  await inspectValues(page);
  await layouts(page);
  if (await chooseRuntime(page, 'all'))
    await expect(page.getByRole('heading', { name: 'Select one app / runtime' })).toBeVisible();
  expect(errors).toEqual([]);
  await writeFile(
    join(evidence, 'storage-desktop.json'),
    JSON.stringify(
      {
        passed: true,
        readOnly: true,
        onDemand: true,
        pagingSearch: true,
        redactionCopyGuards: true,
        missingAndChangedValues: true,
        keyboardBack: true,
        themes: true,
        minimumFont: 14,
        zoom: 2,
        capturedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  console.log('Storage desktop acceptance passed.');
} catch (error) {
  await (
    await application.firstWindow()
  ).screenshot({ path: join(evidence, 'storage-failure.png') });
  throw error;
} finally {
  client?.disconnect();
  await application.close();
  await rm(directory, { recursive: true, force: true });
}
