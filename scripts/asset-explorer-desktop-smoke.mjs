import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createServer } from 'node:http';
import {
  mkdtemp,
  mkdir,
  copyFile,
  writeFile,
  readFile,
  chmod,
  rm,
  realpath,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createAssetFixture } from './assets-test-fixture.mjs';
import { navigateTo } from './desktop-navigation.mjs';
import { captureDetailThemes, verifyDetailHeader } from './detail-header-checks.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';

const evidence = resolve('.bkb-local/evidence/asset-explorer-desktop');
async function prepare(directory) {
  const fixture = await createAssetFixture(directory);
  const entries = [];
  for (let index = 0; index < 53; index++) {
    const path = join(fixture.root, 'image-' + String(index).padStart(2, '0') + '.png');
    await copyFile(resolve('fixtures/expo-058/assets/favicon.png'), path);
    entries.push({
      name: 'image-' + String(index).padStart(2, '0'),
      type: 'png',
      files: [path],
      scales: [1],
    });
  }
  const font = join(fixture.root, 'sample.woff2');
  await copyFile(resolve('assets/fonts/Geist-Variable.woff2'), font);
  entries.push({ name: 'sample', type: 'woff2', files: [font], scales: [1] });
  const svg = join(fixture.root, 'active.svg');
  await writeFile(
    svg,
    '<svg xmlns="http://www.w3.org/2000/svg"><script>throw new Error("never execute")</script></svg>',
  );
  entries.push({ name: 'active', type: 'svg', files: [svg], scales: [1] });
  const server = createServer((request, response) =>
    response.end(
      request.url === '/status'
        ? 'packager-status:running'
        : request.url === '/json/list'
          ? '[]'
          : JSON.stringify(entries),
    ),
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { ...fixture, server, endpoint: 'http://127.0.0.1:' + server.address().port };
}
async function connect(application, page, fixture) {
  await application.evaluate(({ dialog }, fixture) => {
    dialog.showOpenDialog = async (_window, options) => ({
      canceled: false,
      filePaths: [options.title.includes('bkb-assets') ? fixture.manifest : fixture.root],
    });
  }, fixture);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  await expect
    .poll(() => page.evaluate(() => window.bkb.snapshot().then((state) => state.projects.length)))
    .toBe(1);
  const workspaceId = await page.evaluate(() =>
    window.bkb.snapshot().then((state) => state.projects[0].workspaceId),
  );
  await page.evaluate(({ workspaceId, endpoint }) => window.bkb.addMetro(workspaceId, endpoint), {
    workspaceId,
    endpoint: fixture.endpoint,
  });
  await navigateTo(page, 'Assets');
  await expect(page.getByText('55 matching assets.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh assets', exact: true })).toBeEnabled();
  await expect(page.getByText('Collect inventory', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Assets mode')).toHaveCount(0);
  return workspaceId;
}
async function verifyBundleSettings(page, workspaceId) {
  const count = () =>
    page.evaluate(
      (workspaceId) =>
        window.bkb.assetExplorer
          .request({ operation: 'state', workspaceId })
          .then((state) => state.inventories.length),
      workspaceId,
    );
  const before = await count();
  await navigateTo(page, 'Bundle Analysis');
  await expect(page.getByRole('heading', { name: 'Bundle Analysis', exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Import artifact manifest', exact: true }),
  ).toBeVisible();
  await navigateTo(page, 'Assets');
  await expect(page.getByText('55 matching assets.', { exact: false })).toBeVisible();
  expect(await count()).toBe(before);
  await expect(page.getByLabel('Bundle entry', { exact: true })).not.toBeVisible();
  await page.getByText('Bundle settings', { exact: true }).click();
  await page.getByLabel('Bundle entry', { exact: true }).fill('custom-entry');
  await page.getByRole('button', { name: 'Apply bundle settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Refresh assets', exact: true })).toBeEnabled();
  await expect(page.getByText('55 matching assets.', { exact: false })).toBeVisible();
  await page.getByLabel('Bundle entry', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Apply bundle settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Refresh assets', exact: true })).toBeEnabled();
  await page.getByText('Bundle settings', { exact: true }).click();
}
// There is no Metro selector: a second registered Metro must not change which Metro the
// Assets tool reads (the project's own, or its first registered one).
async function verifyMetroSwitch(page, fixture, workspaceId) {
  const server = createServer((request, response) => {
    response.writeHead(request.url === '/json/list' ? 200 : 500);
    response.end('[]');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = 'http://127.0.0.1:' + server.address().port;
  try {
    await page.evaluate(({ workspaceId, endpoint }) => window.bkb.addMetro(workspaceId, endpoint), {
      workspaceId,
      endpoint,
    });
    await expect(page.getByLabel('Metro', { exact: true })).toHaveCount(0);
    await expect(page.getByText('55 matching assets.', { exact: false })).toBeVisible();
    expect(fixture.endpoint).not.toBe(endpoint);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
async function verifyBrowse(application, page) {
  const tiles = page.locator('.ui-asset-tile');
  await expect(tiles).toHaveCount(50);
  await expect(tiles.filter({ hasText: 'image-00.png' }).locator('img')).toBeVisible();
  await tiles.first().scrollIntoViewIfNeeded();
  await captureWindow(application, page, join(evidence, 'image-grid.png'));
  await page.getByRole('button', { name: 'Next assets', exact: true }).click();
  await expect(tiles).toHaveCount(5);
  await navigateTo(page, 'Console');
  await navigateTo(page, 'Assets');
  await expect(tiles).toHaveCount(5);
  await page.getByRole('button', { name: 'Previous assets', exact: true }).click();
  await page.getByLabel('Asset order').selectOption('duplicates');
  await expect(tiles.first()).toContainText('duplicate content');
  await page.getByLabel('Asset size', { exact: true }).selectOption('unknown');
  await expect(page.getByText('No matching assets.', { exact: true })).toBeVisible();
  await page.getByLabel('Asset size', { exact: true }).selectOption('known');
  await page.getByLabel('Search assets', { exact: true }).fill('image-00');
  await expect(tiles).toHaveCount(1);
  await tiles.first().click();
  await expect(
    page.getByRole('region', { name: 'Asset Explorer details', exact: true }),
  ).toContainText('48 × 48 / file header');
  await expect(
    page.getByRole('region', { name: 'Asset Explorer details', exact: true }),
  ).toContainText('53 distinct measured files');
}
async function verifyEditor(page, directory, fixture) {
  const proof = join(directory, 'editor.json');
  const editor = join(directory, 'verification editor');
  await writeFile(
    editor,
    '#!' +
      process.execPath +
      '\nrequire("fs").writeFileSync(' +
      JSON.stringify(proof) +
      ',JSON.stringify(process.argv.slice(2)));\n',
  );
  await chmod(editor, 0o700);
  await page.evaluate(async (executable) => {
    const { defaults } = await window.bkb.getNavigationSettings();
    await window.bkb.saveNavigationSettings({
      ...defaults,
      editor: { kind: 'custom', executable, arguments: ['{file}', '{line}', '{column}'] },
    });
  }, editor);
  await page.getByRole('button', { name: 'Open asset file', exact: true }).click();
  await expect.poll(() => readFile(proof, 'utf8').catch(() => '')).not.toBe('');
  expect(JSON.parse(await readFile(proof, 'utf8'))).toEqual([
    join(fixture.root, 'image-00.png'),
    '1',
    '1',
  ]);
}
async function verifyPreviews(page, fixture, workspaceId) {
  const request = await page.evaluate(async (workspaceId) => {
    const { inventories } = await window.bkb.assetExplorer.request({
      operation: 'state',
      workspaceId,
    });
    const inventory = inventories[0];
    const { page } = await window.bkb.assetExplorer.request({
      operation: 'page',
      workspaceId,
      inventoryId: inventory.id,
      generation: inventory.generation,
      offset: 0,
    });
    const entry = page.entries.find((entry) => entry.name === 'image-00.png');
    return {
      workspaceId,
      inventoryId: inventory.id,
      generation: inventory.generation,
      entryId: entry.id,
      variant: 0,
    };
  }, workspaceId);
  await writeFile(join(fixture.root, 'image-00.png'), 'changed');
  const stale = await page.evaluate(
    (request) => window.bkb.assetExplorer.preview(request),
    request,
  );
  expect(stale.kind).toBe('unavailable');
  expect(stale.reason).toContain('changed');
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await page.getByLabel('Search assets', { exact: true }).fill('');
  await page.getByLabel('Asset kind').selectOption('font');
  await page.locator('.ui-asset-tile').click();
  await expect
    .poll(() =>
      page.locator('.ui-font-sample').evaluate((element) => getComputedStyle(element).fontFamily),
    )
    .toContain('BkbAsset');
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await page.getByLabel('Asset kind').selectOption('image');
  await page.getByLabel('Search assets', { exact: true }).fill('active.svg');
  await page.locator('.ui-asset-tile').click();
  await expect(
    page.getByText('Active SVG content is not rendered.', { exact: false }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Asset Explorer details', exact: true })
      .locator('.ui-asset-preview img, .ui-asset-preview svg, .ui-asset-preview iframe'),
  ).toHaveCount(0);
}
async function verifyLayouts(application, page) {
  const measurements = [];
  for (const theme of ['light', 'dark']) {
    await navigateTo(page, 'Preferences');
    await page.getByLabel('Theme', { exact: true }).selectOption(theme);
    await navigateTo(page, 'Assets');
    await verifySelectGeometry(page);
    await verifyRenderedContrast(page, '.ui-control, .ui-row, .ui-badge, .ui-asset-placeholder');
    await captureWindow(application, page, join(evidence, theme + '.png'));
  }
  for (const zoom of [1, 2]) {
    await application.evaluate(({ BrowserWindow }, zoom) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.setSize(1440, 1000);
      window.webContents.setZoomFactor(zoom);
    }, zoom);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1440 / zoom);
    await page
      .getByRole('button', {
        name: zoom === 2 ? 'Back to Asset Explorer' : 'Close details',
        exact: true,
      })
      .scrollIntoViewIfNeeded();
    measurements.push(
      await page.evaluate(() => ({
        width: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        minimumFont: Math.min(
          ...[...document.querySelectorAll('.assets-view *')]
            .filter((node) => node.getBoundingClientRect().height > 0)
            .map((node) => parseFloat(getComputedStyle(node).fontSize)),
        ),
      })),
    );
    await captureWindow(application, page, join(evidence, 'zoom-' + zoom + '.png'));
  }
  expect(measurements.every((result) => !result.overflow && result.minimumFont >= 14)).toBe(true);
  await page.getByRole('button', { name: 'Back to Asset Explorer', exact: true }).click();
  await expect(page.locator('.ui-asset-tile')).toBeFocused();
  await page.getByRole('button', { name: 'Refresh assets', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Refresh assets', exact: true })).toBeEnabled();
  await expect(page.getByText('55 matching assets.', { exact: false })).toBeVisible();
  return measurements;
}
async function main() {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-explorer-ui-')));
  await mkdir(evidence, { recursive: true });
  const fixture = await prepare(directory);
  const application = await electron.launch({
    executablePath: electronPath,
    args: ['apps/desktop/dist/main.cjs'],
    env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
  });
  try {
    const page = await application.firstWindow();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const workspaceId = await connect(application, page, {
      root: fixture.root,
      manifest: fixture.manifest,
      endpoint: fixture.endpoint,
    });
    await verifyBundleSettings(page, workspaceId);
    await verifyMetroSwitch(page, fixture, workspaceId);
    await verifyBrowse(application, page);
    await verifyEditor(page, directory, fixture);
    // The shared header; the file is opened with "Open asset file" (it is not code).
    await verifyDetailHeader(
      page.getByRole('region', { name: 'Asset Explorer details', exact: true }),
      {
        facts: ['Source', 'Coverage', 'Path', 'Size', 'Dimensions'],
        jump: false,
        buttons: ['Open asset file'],
      },
    );
    await captureDetailThemes(application, page, evidence, 'asset-explorer');
    await verifyPreviews(page, fixture, workspaceId);
    const measurements = await verifyLayouts(application, page);
    expect(errors).toEqual([]);
    await writeFile(
      join(evidence, 'result.json'),
      JSON.stringify(
        {
          passed: true,
          measuredFiles: 55,
          paging: true,
          restoredSelection: true,
          filters: true,
          imageAndFontPreviews: true,
          svgRefused: true,
          changedFileRefused: true,
          sourceEditor: true,
          automaticDiscoveryAndMeasurement: true,
          explicitRefresh: true,
          separateBundleAnalysis: true,
          advancedSettings: true,
          multipleMetroIsolation: true,
          measurements,
        },
        null,
        2,
      ),
    );
    console.log(
      'Asset Explorer desktop passed: collection, measurement, previews, editor, filters, paging, themes and zoom.',
    );
  } catch (error) {
    const [page] = application.windows();
    if (page) await page.screenshot({ path: join(evidence, 'failure.png') });
    throw error;
  } finally {
    await application.close();
    fixture.server.closeAllConnections();
    await new Promise((resolve) => fixture.server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
}
await main();
