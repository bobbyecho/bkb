import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { join, resolve } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import tools from '../../apps/desktop/dist/inspector-tools.cjs';
import { android } from './android.mjs';

const {
  NavigationSettingsStore,
  openSourceInEditor,
  matchesSourceShortcut,
  describeSourceShortcut,
} = tools;

function createPreviewService(page, fixture, store, inspectPoint, launches) {
  let busy = false;
  return async ({ frame }, event) => {
    assert.equal(frame, page.mainFrame());
    assert(!busy, 'An inspector request is already in progress.');
    busy = true;
    try {
      const { preferences } = await store.read();
      const { input, point } = event;
      const open =
        input.kind === 'action' ||
        matchesSourceShortcut(preferences.sourceShortcut, input) ||
        matchesSourceShortcut(preferences.keyboardShortcut, input);
      if (!open && !(input.kind === 'mouse' && input.button === 0)) return null;
      const { source, selection } = await inspectPoint(point);
      if (open) {
        await openSourceInEditor(fixture.root, source, preferences.editor);
        launches.push({ source, editor: preferences.editor.kind, input });
      }
      return {
        opened: open,
        binding:
          describeSourceShortcut(preferences.sourceShortcut) +
          ' opens the selected element in ' +
          preferences.editor.kind,
        description:
          selection.hierarchy.map((entry) => entry.name).join(' → ') +
          '\n' +
          source.file +
          ':' +
          source.line +
          ':' +
          source.column,
      };
    } finally {
      busy = false;
    }
  };
}

async function verifyPreviewInput(page, pointPx, launches, store) {
  const image = page.locator('#preview');
  await expect.poll(() => image.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
  const position = await image.evaluate((element, point) => {
    const bounds = element.getBoundingClientRect();
    return {
      x: bounds.left + element.clientLeft + (point.x / element.naturalWidth) * element.clientWidth,
      y: bounds.top + element.clientTop + (point.y / element.naturalHeight) * element.clientHeight,
    };
  }, pointPx);
  await page.mouse.click(position.x, position.y);
  await expect(page.locator('#status')).toHaveText('Element selected.');
  assert.equal(launches.length, 0);
  await page.mouse.wheel(0, 1);
  assert.equal(launches.length, 0);
  await page.mouse.click(position.x, position.y, { button: 'middle' });
  await expect(page.locator('#status')).toHaveText('Editor command completed.');
  assert.equal(launches.length, 1);
  const { preferences } = await store.read();
  await store.save({
    ...preferences,
    sourceShortcut: { ...preferences.sourceShortcut, kind: 'mouse', button: 0, alt: true },
    keyboardShortcut: {
      ...preferences.keyboardShortcut,
      meta: false,
      control: false,
      alt: true,
      code: 'KeyP',
    },
  });
  await page.mouse.click(position.x, position.y, { button: 'middle' });
  await expect(page.locator('#status')).toHaveText('The input does not match a source shortcut.');
  assert.equal(launches.length, 1);
  await page.keyboard.down('Alt');
  await page.mouse.click(position.x, position.y);
  await page.keyboard.up('Alt');
  await expect(page.locator('#status')).toHaveText('Editor command completed.');
  assert.equal(launches.length, 2);
  await page.keyboard.press('Alt+Shift+KeyP');
  await expect.poll(() => launches.length).toBe(3);
  await expect(page.locator('#status')).toHaveText('Editor command completed.');
  await page.getByRole('button', { name: 'Open in editor', exact: true }).click();
  await expect.poll(() => launches.length).toBe(4);
  await expect(page.locator('#status')).toHaveText('Editor command completed.');
}

export async function probePreview(fixture, serial, directory, pointPx, inspectPoint) {
  const screenshot = android(serial)(['exec-out', 'screencap', '-p'], {
    encoding: null,
    maxBuffer: 16 * 1024 * 1024,
  });
  await writeFile(join(directory, 'inspector-frame.png'), screenshot);
  const userData = join(directory, 'preview-user-data');
  await mkdir(userData, { recursive: true });
  const store = new NavigationSettingsStore(join(directory, 'preview-preferences'), true);
  const launches = [];
  const application = await electron.launch({
    executablePath: electronPath,
    args: [resolve('scripts/probes/preview/main.cjs')],
    env: { ...process.env, BKB_PREVIEW_DATA_DIR: userData },
  });
  try {
    const page = await application.firstWindow();
    await page.waitForFunction(() => typeof window.configurePreview === 'function', undefined, {
      timeout: 10000,
    });
    await page.exposeBinding(
      'inspectSource',
      createPreviewService(page, fixture, store, inspectPoint, launches),
    );
    const { preferences } = await store.read();
    await page.evaluate((configuration) => window.configurePreview(configuration), {
      image: 'data:image/png;base64,' + screenshot.toString('base64'),
      initialPoint: pointPx,
      context: fixture.name + ' / ' + serial,
      binding:
        describeSourceShortcut(preferences.sourceShortcut) +
        ' opens the selected element in ' +
        preferences.editor.kind,
    });
    await verifyPreviewInput(page, pointPx, launches, store);
    await page.screenshot({ path: join(directory, 'inspector-electron.png') });
    return { status: 'observed', scope: 'captured frame; fixed portrait fixture', launches };
  } finally {
    await application.close();
  }
}
