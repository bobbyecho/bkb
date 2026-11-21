import { configureInspectorEditor, verifyInspectorEditor } from './inspector-editor-checks.mjs';
import { findLabel } from './inspector-accessibility.mjs';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { join } from 'node:path';
import { execute } from './probes/process.mjs';
import { emulator } from './probes/android.mjs';
import { captureWindow, verifySelectGeometry } from './sticker-desktop-smoke.mjs';
import { verifyRenderedContrast } from './sticker-control-smoke.mjs';
export async function verifyElementInspector(page, fixture, serial, directory, application, ios) {
  const label = fixture.name === 'rn-062' ? 'React Native 0.62.3 / JSC' : 'Inspect this component';
  const tree = ios
    ? JSON.parse(execute('orca', ['emulator', 'ax', '--device', serial, '--json'])).result
    : emulator(serial, ['ax']);
  const node = findLabel(tree, label);
  assert(node, 'Native accessibility must expose the target label: ' + label);
  const editorConfig =
    process.env.BKB_INSPECTOR_EDITOR === '1'
      ? await configureInspectorEditor(page, directory)
      : undefined;
  await page.getByRole('button', { name: 'Inspect element', exact: true }).click();
  await page.getByRole('button', { name: 'Capture inspection frame', exact: true }).click();
  const image = page.getByRole('img', { name: 'Inspection frame', exact: true });
  await waitForInspector(page, image);
  const dimensions = await image.evaluate((image) => ({
    width: image.naturalWidth,
    height: image.naturalHeight,
  }));
  const point = ios
    ? { x: node.frame.x + node.frame.width / 2, y: node.frame.y + node.frame.height / 2 }
    : {
        x: (node.bounds.left + node.bounds.right) / (2 * dimensions.width),
        y: (node.bounds.top + node.bounds.bottom) / (2 * dimensions.height),
      };
  const bounds = await image.boundingBox();
  assert(bounds);
  await image.click({ position: { x: point.x * bounds.width, y: point.y * bounds.height } });
  await waitForInspector(
    page,
    page.getByRole('heading', { name: 'Component hierarchy', exact: true }),
  );
  const source = page.getByText(
    fixture.name === 'rn-062' ? /App\.js:\d+:\d+/ : /InspectorTarget\.js:\d+:\d+/,
  );
  await expect(source).toBeVisible();
  await expect(page.locator('.inspector-props')).toBeVisible();
  const hierarchy = await page.locator('.inspector-hierarchy').innerText();
  assert(hierarchy.includes(fixture.name === 'rn-062' ? 'App' : 'InspectorTarget'));
  const initialSource = await source.textContent();
  await verifyJsxLocation(fixture, initialSource);
  const editor = editorConfig
    ? await verifyInspectorEditor(
        page,
        fixture,
        serial,
        editorConfig,
        image,
        point,
        ios,
        application,
      )
    : undefined;
  const parent = page.locator('.inspector-hierarchy button').first();
  await parent.click();
  await expect(parent).toHaveAttribute('aria-pressed', 'true', { timeout: 15000 });
  await verifyInspectorLayouts(page, application, directory, image);
  await page.getByRole('button', { name: 'Exit inspect mode', exact: true }).click();
  await expect(image).toHaveCount(0);
  await page.getByRole('button', { name: 'Start preview', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Captured device screen', exact: true })).toBeVisible({
    timeout: 20000,
  });
  return {
    label,
    initialSource,
    hierarchy,
    propsVisible: true,
    hierarchySelection: true,
    screenshotPointFromNativeAccessibility: true,
    editorLaunched: editor?.commandRecorderExecuted ?? false,
    ...(editor ? { editor } : {}),
  };
}

async function waitForInspector(page, locator) {
  const error = page.getByRole('alert');
  await expect
    .poll(async () => (await locator.count()) + (await error.count()), { timeout: 25000 })
    .toBeGreaterThan(0);
  if (await error.count()) throw new Error(await error.first().textContent());
  await expect(locator).toBeVisible();
}

async function verifyJsxLocation(fixture, source) {
  const location = /:(\d+):(\d+)$/.exec(source);
  assert(location, 'Source metadata must include a line and column.');
  const filename = fixture.name === 'rn-062' ? 'App.js' : 'InspectorTarget.js';
  const lines = (await readFile(join(fixture.root, filename), 'utf8')).split(/\r?\n/);
  const selectedLine = lines[Number(location[1]) - 1];
  assert(
    selectedLine?.slice(Number(location[2]) - 1).startsWith('<Text'),
    'Source metadata must identify the selected JSX Text opening.',
  );
}
async function verifyInspectorLayouts(page, application, directory, image) {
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
      await image.scrollIntoViewIfNeeded();
      await captureWindow(
        application,
        page,
        join(directory, 'inspector-' + theme + '-' + width + '.png'),
      );
    }
  }

  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2),
  );
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1),
  );
}
