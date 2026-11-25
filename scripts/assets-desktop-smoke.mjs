import { captureWindow } from './theme-desktop-checks.mjs';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { mkdtemp, mkdir, readFile, writeFile, rm, realpath, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createAssetFixture } from './assets-test-fixture.mjs';
import { navigateTo } from './desktop-navigation.mjs';
import { verifyListDetail } from './detail-header-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';

const evidence = resolve('.bkb-local/evidence');
async function connect(application, page, fixture, node) {
  await application.evaluate(
    ({ dialog }, paths) => {
      dialog.showOpenDialog = async (_window, options) => ({
        canceled: false,
        filePaths: [
          options.title.includes('bkb-assets')
            ? paths.manifest
            : options.title.includes('Node')
              ? paths.node
              : paths.root,
        ],
      });
    },
    { ...fixture, node },
  );
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  await expect
    .poll(() => page.evaluate(() => window.bkb.snapshot().then((state) => state.projects.length)))
    .toBe(1);
  return page.evaluate(() => window.bkb.snapshot().then((state) => state.projects[0].workspaceId));
}
async function waitSnapshots(page, workspaceId, count) {
  await expect
    .poll(
      () =>
        page.evaluate(
          (id) => window.bkb.assets.state(id).then((state) => state.snapshots.length),
          workspaceId,
        ),
      { timeout: 15000 },
    )
    .toBe(count);
  const latest = await page.evaluate(
    (id) => window.bkb.assets.state(id).then((state) => state.snapshots.at(-1).id),
    workspaceId,
  );
  await expect(page.getByRole('combobox', { name: 'Asset snapshot', exact: true })).toHaveValue(
    latest,
  );
}
async function verifySource(page, directory, fixture) {
  const proof = join(directory, 'editor-arguments.json');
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
  await page.getByRole('button', { name: /modules\/module-0.js/ }).click();
  await page.getByRole('button', { name: 'Jump to code', exact: true }).click();
  await expect.poll(() => readFile(proof, 'utf8').catch(() => '')).not.toBe('');
  expect(JSON.parse(await readFile(proof, 'utf8'))).toEqual([
    join(fixture.root, 'modules/module-0.js'),
    '1',
    '1',
  ]);
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
}
async function generateAndBrowse(page, workspaceId) {
  await page.getByRole('button', { name: 'Configure bundle generation' }).click();
  await page.getByRole('button', { name: 'Browse Node executable' }).click();
  await page.getByRole('button', { name: 'Preview bundle command' }).click();
  await expect(page.getByLabel('Bundle command preview')).toContainText('--bundle-output');
  await page.getByRole('button', { name: 'Generate bundle', exact: true }).click();
  await waitSnapshots(page, workspaceId, 2);
  const latest = await page.evaluate(
    (id) => window.bkb.assets.state(id).then((state) => state.snapshots.at(-1).id),
    workspaceId,
  );
  await expect(page.getByRole('combobox', { name: 'Asset snapshot', exact: true })).toHaveValue(
    latest,
  );
  await page.getByRole('button', { name: 'Configure bundle generation' }).click();
  await expect(page.getByText('55 matching entries.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Next entries', exact: true }).click();
  await expect(
    page.getByRole('table', { name: 'Bundle size ranking' }).getByRole('row'),
  ).toHaveCount(6);
  await verifyRestoredAssetPage(page);
  await page.getByRole('button', { name: 'Previous entries', exact: true }).click();
  await expect(
    page.getByRole('table', { name: 'Bundle size ranking' }).getByRole('row'),
  ).toHaveCount(51);
  await page.getByLabel('Search asset entries').fill('module-54');
  await expect(page.getByText('1 matching entry.', { exact: false })).toBeVisible();
  await page.getByLabel('Search asset entries').fill('');
}
async function verifyRestoredAssetPage(page) {
  const row = page.getByRole('table', { name: 'Bundle size ranking' }).getByRole('button').first();
  const name = await row.textContent();
  await row.click();
  await expect(page.getByRole('region', { name: 'Assets details', exact: true })).toBeVisible();
  await navigateTo(page, 'Console');
  await navigateTo(page, 'Bundle Analysis');
  await expect(
    page.getByRole('table', { name: 'Bundle size ranking' }).getByRole('row'),
  ).toHaveCount(6);
  await expect(row).toHaveText(name);
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Assets details', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  const list = page.getByRole('region', { name: 'Assets list', exact: true });
  await list.evaluate((element) => {
    element.scrollTop = 120;
  });
  const offset = await list.evaluate((element) => element.scrollTop);
  await navigateTo(page, 'Console');
  await navigateTo(page, 'Bundle Analysis');
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBe(offset);
}
async function verifyComparison(page, workspaceId, importedId, fixture) {
  await page.getByLabel('Baseline snapshot').selectOption(importedId);
  await expect(
    page.getByRole('alert').filter({ hasText: 'different build configurations' }),
  ).toBeVisible();
  await page.getByLabel('Baseline snapshot').selectOption('');
  const snapshots = await page.evaluate(
    (id) => window.bkb.assets.state(id).then((state) => state.snapshots),
    workspaceId,
  );
  const generated = snapshots.find((snapshot) => snapshot.id !== importedId);
  await verifyComparableSnapshots(page, workspaceId, generated, fixture);
  await page
    .getByRole('combobox', { name: 'Asset snapshot', exact: true })
    .selectOption(importedId);
  await page.getByLabel('Entry category').selectOption('asset');
  await expect(page.getByRole('table').getByText('Duplicate content')).toHaveCount(2);
  await page.getByRole('button', { name: 'Forget snapshot' }).click();
  await expect(page.getByRole('combobox', { name: 'Asset snapshot', exact: true })).toHaveValue(
    importedId,
  );
  await expect(
    page.getByRole('combobox', { name: 'Asset snapshot', exact: true }).locator('option:checked'),
  ).toHaveText('Unavailable snapshot');
  await page
    .getByRole('combobox', { name: 'Asset snapshot', exact: true })
    .selectOption(generated.id);
}
async function verifyComparableSnapshots(page, workspaceId, generated, fixture) {
  const manifest = JSON.parse(await readFile(fixture.manifest, 'utf8'));
  manifest.build.configurationSha256 = generated.build.configurationSha256;
  manifest.build.id = 'comparable-baseline';
  manifest.build.label = 'Comparable imported baseline';
  await writeFile(fixture.manifest, JSON.stringify(manifest));
  await page.getByRole('button', { name: 'Import artifact manifest' }).click();
  await waitSnapshots(page, workspaceId, 3);
  const snapshots = await page.evaluate(
    (id) => window.bkb.assets.state(id).then((state) => state.snapshots),
    workspaceId,
  );
  const baseline = snapshots.find((entry) => entry.build.id === 'comparable-baseline');
  await page
    .getByRole('combobox', { name: 'Asset snapshot', exact: true })
    .selectOption(generated.id);
  await page.getByLabel('Baseline snapshot').selectOption(baseline.id);
  await expect(page.getByRole('heading', { name: 'Snapshot deltas' })).toBeVisible();
  await page.getByLabel('Entry category').selectOption('changes');
  await page.getByLabel('Search asset entries').fill('first.png');
  await expect(page.getByRole('table').getByText('removed', { exact: true })).toBeVisible();
  await page.getByLabel('Search asset entries').fill('generated.png');
  await expect(page.getByRole('table').getByText('added', { exact: true })).toBeVisible();
  await page.getByLabel('Search asset entries').fill('');
}
async function verifyCancellation(page, workspaceId) {
  await page.getByRole('button', { name: 'Configure bundle generation' }).click();
  await page.getByRole('button', { name: 'Browse Node executable' }).click();
  await page.getByLabel('Bundle entry', { exact: true }).fill('slow.js');
  await expect(page.getByRole('button', { name: 'Generate bundle', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Preview bundle command' }).click();
  await page.getByRole('button', { name: 'Generate bundle', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel asset job' }).click();
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.bkb.assets.state(id).then((state) => state.jobs.at(-1).status),
        workspaceId,
      ),
    )
    .toBe('cancelled');
  await page.getByRole('button', { name: 'Configure bundle generation' }).click();
}
async function captureLayouts(application, page, workspaceId) {
  const measurements = [];
  for (const theme of ['light', 'dark']) {
    await navigateTo(page, 'Preferences');
    await page.getByLabel('Theme', { exact: true }).selectOption(theme);
    await navigateTo(page, 'Bundle Analysis');
    const generatedId = await page.evaluate(
      (id) =>
        window.bkb.assets
          .state(id)
          .then((state) => state.snapshots.find((snapshot) => snapshot.moduleCount === 55).id),
      workspaceId,
    );
    await page
      .getByRole('combobox', { name: 'Asset snapshot', exact: true })
      .selectOption(generatedId);
    await page.getByLabel('Entry category').selectOption('module');
    await page.getByRole('heading', { name: 'Size ranking', exact: true }).scrollIntoViewIfNeeded();
    await page.getByRole('table').getByRole('button').first().click();
    await page.screenshot({ path: join(evidence, 'assets-' + theme + '.png') });
  }
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  for (const width of [1440, 1280, 960]) {
    await application.evaluate(
      ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setSize(width, 900),
      width,
    );
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    measurements.push(
      await page.evaluate(() => {
        const table = document.querySelector('.ui-table');
        const headers = [...table.querySelectorAll('th')].map((cell) =>
          cell.getBoundingClientRect(),
        );
        const cells = [...table.querySelectorAll('tbody tr:first-child td')].map((cell) =>
          cell.getBoundingClientRect(),
        );
        return {
          width: window.innerWidth,
          overflow:
            document.documentElement.scrollWidth > window.innerWidth ||
            document.documentElement.scrollHeight > window.innerHeight + 1,
          aligned: headers.every(
            (header, index) =>
              Math.abs(header.left - cells[index].left) <= 1 &&
              Math.abs(header.width - cells[index].width) <= 1,
          ),
          minimumFont: Math.min(
            ...[...document.querySelectorAll('.assets-view *')]
              .filter((node) => node.getBoundingClientRect().height > 0)
              .map((node) => parseFloat(getComputedStyle(node).fontSize)),
          ),
        };
      }),
    );
  }
  expect(
    measurements.every(
      (measurement) =>
        !measurement.overflow && measurement.aligned && measurement.minimumFont >= 14,
    ),
  ).toBe(true);
  await page.screenshot({ path: join(evidence, 'assets-960.png') });
  await application.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.setSize(1440, 1000);
    window.webContents.setZoomFactor(2);
  });
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(720);
  await page.getByRole('heading', { name: 'Size ranking', exact: true }).scrollIntoViewIfNeeded();
  expect(
    await page.evaluate(
      () =>
        // At 200% zoom a short viewport scrolls vertically by design; only horizontal reflow is required.
        document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await captureWindow(application, page, join(evidence, 'assets-200-percent.png'));
  return measurements;
}
async function main() {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-assets-desktop-')));
  await mkdir(evidence, { recursive: true });
  const fixture = await createAssetFixture(directory);
  const application = await electron.launch({
    executablePath: electronPath,
    args: ['apps/desktop/dist/main.cjs'],
    env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
  });
  try {
    const page = await application.firstWindow();
    expect(
      await application.evaluate(({ app }) => [
        app.getPath('userData'),
        app.getPath('sessionData'),
      ]),
    ).toEqual([join(directory, 'state'), join(directory, 'state')]);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const workspaceId = await connect(application, page, fixture, process.execPath);
    await navigateTo(page, 'Bundle Analysis');
    await page.getByRole('button', { name: 'Import artifact manifest' }).click();
    await waitSnapshots(page, workspaceId, 1);
    const importedId = await page
      .getByRole('combobox', { name: 'Asset snapshot', exact: true })
      .inputValue();
    await verifySource(page, directory, fixture);
    await generateAndBrowse(page, workspaceId);
    // Whole-row selection and the shared header on the generated bundle's many entries; Back in
    // the narrow window closes the detail.
    await expect(
      page.getByRole('table', { name: 'Bundle size ranking' }).getByRole('row'),
    ).toHaveCount(51);
    await verifyListDetail(application, page, {
      table: page.getByRole('table', { name: 'Bundle size ranking' }),
      detail: page.getByRole('region', { name: 'Assets details', exact: true }),
      header: { facts: ['Size', 'Package', 'SHA-256', 'Extension'], jump: true },
      directory: evidence,
      name: 'assets',
      pane: 'Assets',
    });
    await verifyComparison(page, workspaceId, importedId, fixture);
    await verifyCancellation(page, workspaceId);
    const measurements = await captureLayouts(application, page, workspaceId);
    expect(errors).toEqual([]);
    await writeFile(
      join(evidence, 'assets-desktop.json'),
      JSON.stringify(
        {
          passed: true,
          import: true,
          generation: true,
          paging: true,
          restoredPagingSelectionAndScroll: true,
          sourceEditor: true,
          comparisonMismatch: true,
          cancellation: true,
          forgottenSelectionRetained: true,
          measurements,
        },
        null,
        2,
      ),
    );
    console.log(
      'Assets desktop smoke passed: import, generation, paging/search, editor, comparison guards, cancellation, snapshots and layout.',
    );
  } catch (error) {
    const [page] = application.windows();
    if (page) await page.screenshot({ path: join(evidence, 'assets-failure.png') });
    throw error;
  } finally {
    await application.close();
    await rm(directory, { recursive: true, force: true });
  }
}
await main();
