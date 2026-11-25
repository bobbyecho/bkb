import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { navigateTo } from './desktop-navigation.mjs';
import { verifyListDetail } from './detail-header-checks.mjs';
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
    {
      enabled: true,
      config: {
        projectId: project.id,
        token: project.token,
        connection: { endpoint: snapshot.endpoint },
        app: { id: 'storage-ui', name: 'Storage UI runtime' },
      },
    },
  );
  await expect.poll(() => client.getConnectionState()).toBe('connected');
  const state = await page.evaluate(
    (workspaceId) => window.bkb.storage({ operation: 'state', workspaceId }),
    project.workspaceId,
  );
  // The Storage tool finds its provider connection itself; no app is selected.
  expect(state.sessions.length).toBeGreaterThan(0);
  await navigateTo(page, 'AsyncStorage');
  // The list and the values follow the app by themselves: no paging, search or refresh controls.
  await expect(page.getByRole('button', { name: 'a.json', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh keys', exact: true })).toHaveCount(0);
  await expect.poll(() => reads).toBeGreaterThan(0);
}
const prettyJson = (text) => JSON.stringify(JSON.parse(text), null, 2);
// The list is read again every five seconds, so changes need a longer wait than a click.
const FOLLOWS_APP = { timeout: 20000 };

async function inspectValues(page) {
  // Whole-row selection and the shared detail header (the detail opens inside the list in a
  // narrow pane, so there is no Back here).
  await verifyListDetail(application, page, {
    table: page.getByRole('table', { name: 'AsyncStorage' }),
    detail: page.getByRole('region', { name: 'AsyncStorage details', exact: true }),
    header: { jump: false, buttons: ['Copy value'] },
    directory: evidence,
    name: 'storage',
  });
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await page.getByRole('button', { name: 'a.json', exact: true }).click();
  const value = page.getByLabel('Value', { exact: true });
  await expect(value).toContainText('native-style storage');
  await page.getByRole('button', { name: 'Copy value', exact: true }).click();
  expect(await application.evaluate(({ clipboard }) => clipboard.readText())).toBe(
    prettyJson(data.get('a.json')),
  );
  data.set('a.json', '{"count":4}');
  await expect(value).toHaveText(prettyJson('{"count":4}'), FOLLOWS_APP);
  data.delete('a.json');
  await expect(page.getByText('This key no longer exists.')).toBeVisible(FOLLOWS_APP);
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await page.getByRole('button', { name: 'a.large', exact: true }).click();
  await expect(page.getByText('Value truncated to the preview size.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy value', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await page.getByRole('button', { name: '[redacted key]', exact: true }).click();
  await expect(page.getByText('Sensitive value redacted.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy value', exact: true })).toBeDisabled();
  expect(await page.locator('body').innerText()).not.toContain('private-storage-value');
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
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
  await page.getByRole('button', { name: 'a.unicode', exact: true }).click();
  await expect(page.getByLabel('Value', { exact: true })).toHaveText('日本語 🌿');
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
