import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { execute } from './probes/process.mjs';
import { expect } from '@playwright/test';
import { android, emulator } from './probes/android.mjs';
import { findLabel } from './inspector-accessibility.mjs';
export {
  capture as captureInspectorFrame,
  clickPoint as clickInspectorPoint,
  records as readInspectorEditorCommands,
};
export async function configureInspectorEditor(page, directory) {
  const script = join(directory, 'editor.cjs');
  const record = join(directory, 'editor.jsonl');
  await writeFile(
    script,
    "require('node:fs').appendFileSync(process.argv[2], JSON.stringify({owner:process.argv[3],file:process.argv[4],line:process.argv[5],column:process.argv[6]})+String.fromCharCode(10));",
  );
  const globalEditor = {
    kind: 'custom',
    executable: process.execPath,
    arguments: [script, record, 'global', '{file}', '{line}', '{column}'],
  };
  const projectEditor = {
    ...globalEditor,
    arguments: [script, record, 'project', '{file}', '{line}', '{column}'],
  };
  const workspaceId = await page.getByLabel('Project', { exact: true }).inputValue();
  await page.evaluate(
    async ({ globalEditor, projectEditor, workspaceId }) => {
      const settings = await window.bkb.getNavigationSettings();
      await window.bkb.saveNavigationSettings({ ...settings.preferences, editor: globalEditor });
      await window.bkb.saveProjectEditor(workspaceId, projectEditor);
    },
    { globalEditor, projectEditor, workspaceId },
  );
  return { record, workspaceId };
}
export async function verifyInspectorEditor(
  page,
  fixture,
  serial,
  configuration,
  image,
  point,
  ios,
  application,
) {
  const rotationOnly = process.env.BKB_INSPECTOR_ROTATION_ONLY === '1';
  if (!rotationOnly) await verifyEditorGestures(page, configuration, image, point, application);
  const gesture = rotationOnly ? { button: 'middle' } : { modifiers: ['Alt'] };
  let rotation;
  if (ios)
    rotation = await verifySimulatorRotation(page, serial, configuration, image, point, gesture);
  else if (fixture.name === 'rn-070')
    rotation = await verifyRotation(page, serial, configuration, image, point, gesture);
  const calls = await records(configuration.record);
  assert(calls.length > 0, 'Inspector editor acceptance must execute a command.');
  for (const call of calls) {
    assert.equal(
      call.file,
      join(fixture.root, fixture.name === 'rn-062' ? 'App.js' : 'InspectorTarget.js'),
    );
    const source = (await readFile(call.file, 'utf8')).split(/\r?\n/)[Number(call.line) - 1];
    assert(source?.slice(Number(call.column) - 1).startsWith('<Text'));
  }
  await capture(page, image);
  await clickPoint(image, point);
  return {
    commandRecorderExecuted: calls.length > 0,
    installedEditorGuiOpened: false,
    ...(rotationOnly
      ? {}
      : {
          defaultMiddleClick: true,
          keyboardAlternative: true,
          remappedAltClick: true,
          projectAndGlobalEditors: true,
        }),
    calls,
    ...(rotation ? { rotation } : {}),
  };
}
async function verifyRotation(page, serial, configuration, image, portraitPoint, gesture) {
  const adb = android(serial);
  const keys = ['user_rotation', 'accelerometer_rotation'];
  const previous = keys.map((key) => adb(['shell', 'settings', 'get', 'system', key]).trim());
  await capture(page, image);
  await clickPoint(image, portraitPoint);
  await expect(image.locator('..')).toBeEnabled({ timeout: 15000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  const count = (await records(configuration.record)).length;
  try {
    emulator(serial, ['rotate', 'landscape_left']);
    await expect.poll(() => androidLandscape(adb)).toBe(true);
    await page.getByRole('button', { name: 'Open in editor', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(/geometry changed|Capture a new frame/);
    assert.equal((await records(configuration.record)).length, count);
    const node = findLabel(emulator(serial, ['ax']), 'Inspect this component');
    assert(node);
    await capture(page, image);
    const size = await image.evaluate((node) => ({
      width: node.naturalWidth,
      height: node.naturalHeight,
    }));
    assert(size.width > size.height);
    const point = {
      x: (node.bounds.left + node.bounds.right) / (2 * size.width),
      y: (node.bounds.top + node.bounds.bottom) / (2 * size.height),
    };
    await clickPoint(image, point, gesture);
    await expect
      .poll(async () => (await records(configuration.record)).length, { timeout: 20000 })
      .toBe(count + 1);
    return {
      stalePortraitFrameRejected: true,
      landscapeSourceOpened: true,
      settingsRestored: true,
    };
  } finally {
    emulator(serial, ['rotate', 'portrait']);
    await expect.poll(() => androidLandscape(adb)).toBe(false);
    assert(findLabel(emulator(serial, ['ax']), 'Inspect this component'));
    for (const [index, key] of keys.entries()) {
      const value = previous[index];
      adb(
        value === 'null'
          ? ['shell', 'settings', 'delete', 'system', key]
          : ['shell', 'settings', 'put', 'system', key, value],
      );
    }
    await expect
      .poll(() => keys.map((key) => adb(['shell', 'settings', 'get', 'system', key]).trim()))
      .toEqual(previous);
  }
}
function androidLandscape(adb) {
  const bytes = adb(['exec-out', 'screencap', '-p'], {
    encoding: null,
    maxBuffer: 16 * 1024 * 1024,
  });
  return bytes.readUInt32BE(16) > bytes.readUInt32BE(20);
}
async function records(file) {
  try {
    return (await readFile(file, 'utf8'))
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}
async function clickPoint(image, point, options = {}) {
  await image.scrollIntoViewIfNeeded();
  const bounds = await image.boundingBox();
  assert(bounds);
  await image.click({
    ...options,
    position: { x: point.x * bounds.width, y: point.y * bounds.height },
  });
}
async function capture(page, image) {
  await page.getByRole('button', { name: 'Capture inspection frame', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Inspecting the selected runtime' }),
  ).toHaveCount(0, { timeout: 25000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(image).toBeVisible();
}
async function restartMode(page) {
  await page.getByRole('button', { name: 'Exit inspect mode', exact: true }).click();
  await page.getByRole('button', { name: 'Inspect element', exact: true }).click();
}

async function verifyRemappedGesture(page, configuration, image, click) {
  await page.evaluate(async () => {
    const state = await window.bkb.getNavigationSettings();
    await window.bkb.saveNavigationSettings({
      ...state.preferences,
      sourceShortcut: {
        kind: 'mouse',
        button: 0,
        alt: true,
        control: false,
        meta: false,
        shift: false,
      },
    });
  });
  await restartMode(page);
  await capture(page, image);
  await click({ button: 'middle' });
  await expect(
    page.getByRole('status').filter({ hasText: 'Inspecting the selected runtime' }),
  ).toHaveCount(0);
  assert.equal((await records(configuration.record)).length, 3);
  await click({ modifiers: ['Alt'] });
  await expect
    .poll(async () => (await records(configuration.record)).length, { timeout: 20000 })
    .toBe(4);
}

async function verifySimulatorRotation(page, serial, configuration, image, portraitPoint, gesture) {
  const portraitNode = findLabel(emulator(serial, ['ax']), 'Inspect this component');
  assert(portraitNode);
  await capture(page, image);
  await clickPoint(image, portraitPoint);
  await expect(image.locator('..')).toBeEnabled({ timeout: 15000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  try {
    for (const direction of ['landscape_left', 'landscape_right']) {
      await verifySimulatorLandscape(page, serial, configuration, image, direction, gesture);
    }
    return {
      stalePortraitFrameRejected: true,
      oppositeLandscapeFrameRejected: true,
      landscapeSourceOpened: true,
      directions: ['landscape_left', 'landscape_right'],
      orientationRestored: true,
    };
  } catch (error) {
    await writeFile(
      join(dirname(configuration.record), 'rotation-simulator.png'),
      simulatorFrame(serial),
    );
    await writeFile(
      join(dirname(configuration.record), 'rotation-simulator-ax.json'),
      JSON.stringify(emulator(serial, ['ax'])),
    );
    throw error;
  } finally {
    emulator(serial, ['rotate', 'portrait']);
    await expect
      .poll(() => findLabel(emulator(serial, ['ax']), 'Inspect this component')?.frame)
      .toEqual(portraitNode.frame);
  }
}
async function verifySimulatorLandscape(page, serial, configuration, image, direction, gesture) {
  const count = (await records(configuration.record)).length;
  emulator(serial, ['rotate', direction]);
  const node = findLabel(emulator(serial, ['ax']), 'Inspect this component');
  assert(node);
  await page.getByRole('button', { name: 'Open in editor', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(/geometry changed|Capture a new frame/);
  assert.equal((await records(configuration.record)).length, count);
  await capture(page, image);
  const size = await image.evaluate((node) => ({
    width: node.naturalWidth,
    height: node.naturalHeight,
  }));
  assert(size.width > size.height);
  await image.screenshot({
    path: join(dirname(configuration.record), 'inspector-' + direction + '.png'),
  });
  await clickPoint(
    image,
    { x: node.frame.x + node.frame.width / 2, y: node.frame.y + node.frame.height / 2 },
    gesture,
  );
  await expect
    .poll(async () => (await records(configuration.record)).length, { timeout: 20000 })
    .toBe(count + 1);
  await expect(image.locator('..')).toBeEnabled({ timeout: 15000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
}

function simulatorFrame(serial) {
  return execute('xcrun', ['simctl', 'io', serial, 'screenshot', '--type=png', '-'], {
    encoding: null,
    maxBuffer: 16 * 1024 * 1024,
  });
}

async function verifyEditorGestures(page, configuration, image, point, application) {
  const click = async (options = {}) => clickPoint(image, point, options);
  await click({ button: 'middle' });
  await expect
    .poll(async () => (await records(configuration.record)).length, { timeout: 20000 })
    .toBe(1);
  await capture(page, image);
  await click();
  await page.getByRole('button', { name: 'Open in editor', exact: true }).click();
  await expect
    .poll(async () => (await records(configuration.record)).length, { timeout: 20000 })
    .toBe(2);
  await page.evaluate((id) => window.bkb.saveProjectEditor(id, null), configuration.workspaceId);
  await capture(page, image);
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2),
  );
  await click();
  await expect(image.locator('..')).toBeEnabled({ timeout: 15000 });
  await image.locator('..').focus();
  await page.keyboard.press('Meta+Shift+Enter');
  await expect
    .poll(async () => (await records(configuration.record)).length, { timeout: 20000 })
    .toBe(3);
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1),
  );
  await verifyRemappedGesture(page, configuration, image, click);
  const calls = await records(configuration.record);
  assert.deepEqual(
    calls.map((call) => call.owner),
    ['project', 'project', 'global', 'global'],
  );
}
