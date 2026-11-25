import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { navigateTo } from './desktop-navigation.mjs';
import { verifyListDetail } from './detail-header-checks.mjs';
import { captureWindow } from './theme-desktop-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';

const require = createRequire(import.meta.url);
const { createImageDiagnostics, ImageLoadObserver } = require('../packages/sdk/dist/images.cjs');
const evidence = resolve('.bkb-local/evidence');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-images-')));
const root = join(directory, 'image-app');
await mkdir(root);
await mkdir(evidence, { recursive: true });
await writeFile(
  join(root, 'package.json'),
  JSON.stringify({ name: 'image-app', dependencies: { 'react-native': '0.70.15' } }),
);
await writeFile(join(root, 'App.js'), 'export const image = true;\n');
const editorResult = join(directory, 'editor.json');
const editorScript = join(directory, 'editor.cjs');
await writeFile(
  editorScript,
  `require('node:fs').writeFileSync(${JSON.stringify(editorResult)}, JSON.stringify(process.argv.slice(2)));`,
);
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
let client;
async function snapshot(page) {
  return page.evaluate(() => window.bkb.snapshot());
}
async function connect(page) {
  await application.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] });
  }, root);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  await expect.poll(async () => (await snapshot(page)).projects.length).toBe(1);
  const initial = await snapshot(page);
  const project = initial.projects[0];
  client = createImageDiagnostics(
    [{ providerId: 'react-native-image', version: '0.70.15', platform: 'android' }],
    {
      enabled: true,
      config: {
        projectId: project.id,
        token: project.token,
        connection: { endpoint: initial.endpoint },
        app: { id: 'images.smoke', name: 'Images smoke runtime' },
      },
    },
  );
  await expect.poll(async () => (await snapshot(page)).images.length).toBe(1);
  return (await snapshot(page)).images[0];
}
async function emitLoads() {
  const thumbnail =
    'data:image/png;base64,' +
    (await readFile('fixtures/expo-058/assets/favicon.png')).toString('base64');
  for (let index = 0; index < 55; index++) {
    let elapsed = 0;
    const observer = new ImageLoadObserver(
      client,
      'react-native-image',
      'instance-' + index,
      0,
      {
        uri:
          'https://images.test/' +
          (index < 3 ? 'repeated.png' : 'image-' + index + '.png') +
          '?token=private',
      },
      { file: 'App.js', line: 1, column: 1 },
      () => elapsed,
      thumbnail,
      2,
    );
    observer.mount();
    observer.layout({ width: 12, height: 12 });
    observer.start();
    elapsed = index * 5;
    observer.succeed({ width: 24, height: 24 });
    observer.end();
    observer.dispose();
    if (index % 10 === 9) await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
async function checkDetails(page) {
  await page.getByLabel('Search images').fill('repeated.png');
  await expect(
    page.getByRole('region', { name: 'Image loads', exact: true }).getByRole('button'),
  ).toHaveCount(3);
  await page
    .getByRole('button', { name: 'https://images.test/repeated.png', exact: true })
    .first()
    .focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Image load details', { exact: true })).toBeVisible();
  await expect(page.getByAltText('Captured image thumbnail')).toBeVisible();
  const facts = page.getByLabel('Image load details', { exact: true });
  await expect(facts.locator('dt:text-is("Natural size") + dd')).toHaveText('24 × 24');
  await expect(facts.locator('dt:text-is("Display size") + dd')).toHaveText(
    '12 × 12 logical pixels',
  );
  await expect(facts.locator('dt:text-is("Pixel ratio") + dd')).toHaveText('2');
  await verifyListDetail(application, page, {
    table: page.getByRole('table', { name: 'Image loads' }),
    detail: page.getByRole('region', { name: 'Images details', exact: true }),
    header: {
      facts: ['Duration', 'Natural size', 'Display size', 'Pixel ratio', 'Cache'],
      jump: true,
    },
    directory: evidence,
    name: 'images',
    pane: 'Images',
  });
  await page
    .getByRole('button', { name: 'https://images.test/repeated.png', exact: true })
    .first()
    .click();
  await page.evaluate(
    async ({ editorScript, executable }) => {
      const state = await window.bkb.getNavigationSettings();
      await window.bkb.saveNavigationSettings({
        ...state.preferences,
        editor: {
          kind: 'custom',
          executable,
          arguments: [editorScript, '{file}', '{line}', '{column}'],
        },
      });
    },
    { editorScript, executable: process.execPath },
  );
  await page.getByRole('button', { name: 'Jump to code', exact: true }).click();
  await expect
    .poll(async () => JSON.parse(await readFile(editorResult, 'utf8').catch(() => '[]')))
    .toEqual([join(root, 'App.js'), '1', '1']);
  await page.getByLabel('Order', { exact: true }).selectOption('duration');
  await expect(
    page
      .getByRole('region', { name: 'Image loads', exact: true })
      .getByRole('row')
      .nth(1)
      .getByRole('cell')
      .nth(2),
  ).toHaveText('10.0 ms');
  await page.getByLabel('Order', { exact: true }).selectOption('repeated');
  await captureWindow(application, page, join(evidence, 'images-detail.png'));
}
async function verifyLayout(page) {
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [1440, 960]) {
      await page.locator('.images-view').evaluate((element) => {
        element.scrollTop = 0;
      });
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
        .locator('.images-view *')
        .evaluateAll((elements) =>
          elements
            .filter(
              (element) =>
                element.textContent?.trim() && element.getBoundingClientRect().height > 0,
            )
            .map((element) => parseFloat(getComputedStyle(element).fontSize)),
        );
      assert(sizes.every((size) => size >= 14));
      await captureWindow(application, page, join(evidence, `images-${theme}-${width}.png`));
    }
  }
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
  await captureWindow(application, page, join(evidence, 'images-200-percent.png'));
}
async function run() {
  const page = await application.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await expect(
    page.getByRole('button', { name: 'Add project', exact: true }).first(),
  ).toBeVisible();
  await navigateTo(page, 'Images');
  const session = await connect(page);
  // The Images tool finds its provider connection itself; no app is selected.
  expect(session.scope.targetId).toBeTruthy();
  // Capture starts by itself while Images is open.
  await expect.poll(() => client.active('react-native-image')).toBe(true);
  await emitLoads();
  await expect.poll(async () => (await snapshot(page)).images[0].loads.length).toBe(55);
  const table = page.getByRole('region', { name: 'Image loads', exact: true });
  await expect(table.getByRole('button')).toHaveCount(55);
  await checkDetails(page);
  await verifyLayout(page);
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1),
  );
  await navigateTo(page, 'Console');
  await expect.poll(() => client.active('react-native-image')).toBe(false);
  await navigateTo(page, 'Images');
  await expect(page.getByLabel('Search images')).toHaveValue('repeated.png');
  await expect(page.getByLabel('Order', { exact: true })).toHaveValue('repeated');
  await expect(page.getByLabel('Image load details', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Images', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Image loads', exact: true }).getByRole('button'),
  ).toHaveCount(3);
  await page.getByRole('button', { name: 'Clear images', exact: true }).click();
  await expect.poll(async () => (await snapshot(page)).images[0].loads.length).toBe(0);
  expect(errors).toEqual([]);
  await writeFile(
    join(evidence, 'images-desktop.json'),
    JSON.stringify(
      {
        passed: true,
        checks: [
          'empty-state',
          'authenticated-capture',
          '55-load-pages',
          'search',
          'repeat-order',
          'inline-thumbnail',
          'configured-editor',
          'theme-layouts',
          '200-percent-zoom',
          'stop-on-navigation',
          'restored-filters-selection-and-back',
          'clear',
        ],
        capturedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
}
try {
  await run();
  console.log('Images desktop smoke passed.');
} catch (error) {
  const page = await application.firstWindow();
  await page.screenshot({ path: join(evidence, 'images-failure.png') });
  throw error;
} finally {
  client?.disconnect();
  await application.close();
  await rm(directory, { recursive: true, force: true });
}
