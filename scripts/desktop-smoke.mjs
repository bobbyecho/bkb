import { metroScanIdle, navigateTo, openSetup, selectedRuntime } from './desktop-navigation.mjs';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm, realpath, readFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { checkSavedMetros } from './metro-desktop-smoke.mjs';
import { checkThemeLayout } from './theme-desktop-checks.mjs';
import { checkAssetExplorerBridge } from './asset-explorer-desktop-checks.mjs';
import { checkInspectionPane, checkGuidedSetup } from './inspection-desktop-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';

const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const evidence = resolve('.bkb-local/evidence');

async function createFixture(directory, name) {
  const root = join(directory, name);
  await mkdir(root);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name, dependencies: { 'react-native': '0.62.3' } }),
  );
  return root;
}

async function connectProject(application, page, root) {
  await application.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
  }, root);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  await expect
    .poll(
      async () =>
        page.evaluate(
          (expectedRoot) =>
            window.bkb
              .snapshot()
              .then((snapshot) =>
                snapshot.projects.some((project) => project.root === expectedRoot),
              ),
          root,
        ),
      { timeout: 10000 },
    )
    .toBe(true);
}

async function emitSdkEvents(page) {
  const snapshot = await page.evaluate(() => window.bkb.snapshot());
  const project = snapshot.projects[0];
  if (!project) throw new Error('Project was not registered.');
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: snapshot.endpoint },
      app: { id: 'dev.bkb.smoke', name: 'SDK smoke runtime' },
    },
  });
  logger.channel('sqlite').log('SELECT products', { rows: 3, token: 'must-be-redacted' });
  logger.table('results', [{ id: 1, name: 'Product' }]);
  const span = logger.startSpan('load-products');
  span.end({ count: 3 });
  return logger;
}

async function checkLogInteractions(page) {
  await expect(page.getByText('SELECT products', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /SELECT products/ }).click();
  await expect(
    page.getByLabel('Selected event', { exact: true }).getByText('[redacted]', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Copy logs' }).click();
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByRole('searchbox', { name: 'Search logs' }).fill('not-present');
  await expect(page.getByText('No matching logs')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search logs' }).fill('');
  await page.getByLabel('Level', { exact: true }).selectOption('error');
  await expect(page.getByText('No matching logs')).toBeVisible();
  await page.getByLabel('Level', { exact: true }).selectOption('all');
}

async function checkConnections(application, page) {
  await checkAssetExplorerBridge(page);
  await openSetup(page, 'Connected apps', 'Tool coverage', 'Integration examples');
  await checkGuidedSetup(application, page);
  await page.getByRole('button', { name: 'Copy SDK setup' }).click();
  const copied = await application.evaluate(({ clipboard }) => clipboard.readText());
  const setup = JSON.parse(copied);
  expect(setup.connection?.endpoint ?? 'ws://127.0.0.1:8347').toMatch(/^ws:\/\/127\.0\.0\.1:/);
  expect(setup.token.length).toBeGreaterThan(20);
  expect(setup.enabled).toBeUndefined();
  await openSetup(page, 'Devices');
  await page.getByRole('button', { name: 'Refresh devices' }).click();
  await navigateTo(page, 'Metro');
  await metroScanIdle(page);
  await page.getByRole('button', { name: 'Attach Metro', exact: true }).first().click();
  await page.getByLabel(/Metro endpoint/).fill('https://example.invalid');
  await page.getByRole('button', { name: 'Attach', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await navigateTo(page, 'Console');
}

async function checkProjectSwitching(application, page, directory) {
  const second = await createFixture(directory, 'second-app');
  await connectProject(application, page, second);
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'second-app' });
  await expect(page.getByText('SELECT products', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Device', { exact: true })).toHaveValue('all');
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'mobile-app' });
  await expect(page.getByLabel('Device', { exact: true })).toHaveValue('all');
  // Console opens at the newest row; search for the older SQL event.
  await page.getByRole('searchbox', { name: 'Search logs' }).fill('SELECT products');
  await expect(page.getByText('SELECT products', { exact: true })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search logs' }).fill('');
  const target = await selectedRuntime(page).getAttribute('data-runtime-id');
  if (!target || target === 'all') throw new Error('The single SDK runtime was not followed.');
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'second-app' });
  await expect(page.getByLabel('Device', { exact: true })).toHaveValue('all');
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'mobile-app' });
  await expect(selectedRuntime(page)).toHaveAttribute('data-runtime-id', target);
  await navigateTo(page, 'Preferences');
  await page.getByRole('button', { name: 'Remove selected project' }).click();
  await expect
    .poll(() => page.evaluate(() => window.bkb.snapshot().then((s) => s.projects.length)))
    .toBe(1);
  // The removed project leaves the selection; the only remaining project is selected.
  const remaining = await page.evaluate(() =>
    window.bkb.snapshot().then((snapshot) => snapshot.projects[0]?.workspaceId ?? ''),
  );
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue(remaining);
}

async function checkThemeAndLayout(application, page) {
  await navigateTo(page, 'Preferences');
  await page.getByLabel('Theme', { exact: true }).selectOption('dark');
  await page.screenshot({ path: join(evidence, 'desktop-dark.png') });
  await page.getByLabel('Theme', { exact: true }).selectOption('light');
  await navigateTo(page, 'Console');
  await page.screenshot({ path: join(evidence, 'desktop-light.png') });
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(960, 640),
  );
  await page.screenshot({ path: join(evidence, 'desktop-960.png') });
  const measurements = await page.evaluate(async () => {
    await document.fonts.ready;
    const sizes = [...document.querySelectorAll('body *')]
      .filter(
        (element) => element.textContent?.trim() && element.getBoundingClientRect().height > 0,
      )
      .map((element) => parseFloat(getComputedStyle(element).fontSize));
    return {
      minFont: Math.min(...sizes),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      fontLoaded: document.fonts.check('14px "Geist"') && document.fonts.check('14px "Geist Mono"'),
      nodeExposed: typeof window.require !== 'undefined',
    };
  });
  expect(measurements).toEqual({
    minFont: 14,
    overflow: false,
    fontLoaded: true,
    nodeExposed: false,
  });
  return measurements;
}

async function recordSourceShortcuts(page) {
  // The default is a modified left click (Command on macOS, Control elsewhere).
  await expect(page.getByText(/^(Command|Control) \+ Left click$/)).toBeVisible();
  const area = page.getByRole('region', { name: 'Shortcut test area', exact: true });
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
  await area.click({ button: 'middle' });
  await expect(page.getByText('Shortcut detected (1).', { exact: true })).toHaveCount(0);
  await area.click({ modifiers: [modifier] });
  await expect(page.getByText('Shortcut detected (1).', { exact: true })).toBeVisible();
  await area.dispatchEvent('wheel', { deltaY: 100 });
  await expect(page.getByText('Shortcut detected (1).', { exact: true })).toBeVisible();
  const gesture = page.getByRole('button', { name: 'Record open source gesture', exact: true });
  await gesture.click();
  await expect(gesture).toHaveAttribute('aria-pressed', 'true');
  await gesture.click({ modifiers: ['Alt'] });
  await expect(gesture).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Alt + Left click', { exact: true })).toBeVisible();
  await area.click({ modifiers: ['Alt'] });
  await expect(page.getByText('Shortcut detected (2).', { exact: true })).toBeVisible();
  const keyboard = page.getByRole('button', { name: 'Record keyboard shortcut', exact: true });
  await keyboard.click();
  await expect(keyboard).toHaveAttribute('aria-pressed', 'true');
  await keyboard.press('Alt+Shift+P');
  await expect(keyboard).toHaveAttribute('aria-pressed', 'false');
  await area.focus();
  await area.press('Alt+Shift+P');
  await expect(page.getByText('Shortcut detected (3).', { exact: true })).toBeVisible();
  await keyboard.click();
  await expect(keyboard).toHaveAttribute('aria-pressed', 'true');
  await keyboard.press('Meta+R');
  await expect(
    page.getByText('Choose another combination; this key is reserved by the application.', {
      exact: true,
    }),
  ).toBeVisible();
  await keyboard.press('Escape');
  await expect(keyboard).toHaveAttribute('aria-pressed', 'false');
}

async function checkCustomEditor(application, page, directory) {
  await page.getByLabel('Preferred editor', { exact: true }).selectOption('custom');
  const executable = join(directory, 'editor with spaces');
  await symlink(process.execPath, executable);
  await application.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
  }, executable);
  await page.getByRole('button', { name: 'Browse executable' }).click();
  await expect(page.getByLabel('Editor executable', { exact: true })).toHaveValue(executable);
  await page.getByLabel('Editor arguments', { exact: true }).fill('invalid json');
  await expect(page.getByRole('button', { name: 'Save source navigation' })).toBeDisabled();
  await page.getByLabel('Editor arguments', { exact: true }).fill('["--open","{file}","{line}"]');
  await page.getByRole('button', { name: 'Save source navigation' }).click();
  await expect(page.getByText('Settings saved.', { exact: true })).toBeVisible();
  const persisted = JSON.parse(
    await readFile(join(directory, 'state/navigation-settings.json'), 'utf8'),
  );
  expect(persisted.editor).toEqual({
    kind: 'custom',
    executable,
    arguments: ['--open', '{file}', '{line}'],
  });
}

async function checkSourcePreferences(application, page, directory) {
  await navigateTo(page, 'Preferences');
  await expect(page.getByLabel('Preferred editor', { exact: true })).toHaveValue('vscode');
  await recordSourceShortcuts(page);
  await page.getByLabel('Preferred editor', { exact: true }).selectOption('windsurf');
  await page.getByLabel('Preferred editor', { exact: true }).selectOption('cursor');
  await page.getByRole('button', { name: 'Save source navigation' }).click();
  await expect(page.getByText('Settings saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Local agent ready', { exact: true })).toBeVisible();
  await navigateTo(page, 'Preferences');
  await expect(page.getByLabel('Preferred editor', { exact: true })).toHaveValue('cursor');
  await expect(page.getByText('Alt + Left click', { exact: true })).toBeVisible();
  await expect(page.getByText('Alt + Shift + P', { exact: true })).toBeVisible();
  await page
    .getByRole('group', { name: 'Open source gesture', exact: true })
    .evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: join(evidence, 'source-navigation-settings.png') });
  await page.getByRole('button', { name: 'Save source navigation' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(evidence, 'source-navigation-controls.png') });
  await checkCustomEditor(application, page, directory);
  await page.getByRole('button', { name: 'Restore navigation defaults' }).click();
  await page.getByRole('button', { name: 'Save source navigation' }).click();
  await expect(page.getByText('Settings saved.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Preferred editor', { exact: true })).toHaveValue('vscode');
  await expect(page.getByText(/^(Command|Control) \+ Left click$/)).toBeVisible();
}

async function main() {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-desktop-')));
  await mkdir(evidence, { recursive: true });
  const projectRoot = await createFixture(directory, 'mobile-app');
  const application = await electron.launch({
    executablePath: electronPath,
    args: ['apps/desktop/dist/main.cjs'],
    env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
  });
  let logger;
  try {
    const page = await application.firstWindow();
    const errors = [];
    page.on('pageerror', (error) => {
      errors.push(error.message);
      console.error(error.message);
    });
    await expect(page.getByText('Local agent ready', { exact: true })).toBeVisible();
    await connectProject(application, page, projectRoot);
    logger = await emitSdkEvents(page);
    await checkLogInteractions(page);
    await checkInspectionPane(application, page, logger, evidence);
    await checkConnections(application, page);
    await checkSavedMetros(page, evidence);
    await expect(page.getByRole('button', { name: 'Export logs' })).toHaveCount(0);
    expect(await page.evaluate(() => 'exportLogs' in window.bkb)).toBe(false);
    const measurements = await checkThemeAndLayout(application, page);
    await checkThemeLayout(application, page, logger, evidence);
    await checkProjectSwitching(application, page, directory);
    await checkSourcePreferences(application, page, directory);
    expect(errors).toEqual([]);
    await writeFile(
      join(evidence, 'desktop-smoke.json'),
      JSON.stringify(
        {
          passed: true,
          sharedInspectionPane: true,
          assetExplorerBridge: true,
          guidedSetupAndWorkspaceContext: true,
          capturedAt: new Date().toISOString(),
          savedMetros: {
            offlineRegistration: true,
            reconnect: true,
            forget: true,
            scopedSelection: true,
            reloadPersistence: true,
          },
          measurements,
          navigationSettings: {
            persisted: true,
            mouseAndKeyboardRemapping: true,
            customEditor: true,
            restoredDefaults: true,
          },
          screenshots: [
            'desktop-light.png',
            'desktop-dark.png',
            'desktop-960.png',
            'multi-metro-connections.png',
            'source-navigation-settings.png',
            'source-navigation-controls.png',
          ],
        },
        null,
        2,
      ),
    );
    console.log(
      'Desktop smoke passed: agent/SDK delivery, logs, themes, fonts, renderer isolation, remappable source shortcuts, editor preferences and persisted settings.',
    );
  } catch (error) {
    const pages = application.windows();
    if (pages[0]) await pages[0].screenshot({ path: join(evidence, 'desktop-failure.png') });
    throw error;
  } finally {
    logger?.disconnect();
    await application.close();
    await rm(directory, { recursive: true, force: true });
  }
}

await main();
