import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { navigateTo } from './desktop-navigation.mjs';
import { captureWindow } from './theme-desktop-checks.mjs';
import { captureDetailThemes, verifyDetailHeader } from './detail-header-checks.mjs';
import { verifyReconnectButton, verifyForceStop } from './metro-row-buttons-checks.mjs';
import { verifyRowSelection } from './table-row-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';

// The Metro page in the real desktop app against a real Metro: the rn-070 fixture's own
// `react-native start` (under that fixture's Node), started outside BKB on a port inside the
// scan range. Covers the list, the detail, the stop confirmation, focus return, the palette,
// a port held by a program that is not a Metro, the empty state, the Setup link and both themes.
// Only the Metro this script starts is ever stopped.
process.env.BKB_WINDOW_MIN = '0';
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const loggers = [];
const MENU_BUTTON = 'More actions for the Metro on port 8117';
const METRO_PORT = 8118;
const fixtureNode =
  process.env.BKB_FIXTURE_NODE ?? join(homedir(), '.nvm/versions/node/v16.20.2/bin/node');
const fixtureRoot = await realpath(resolve('fixtures/rn-070'));
const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-metro-ui-')));
const evidence = resolve('.bkb-local/evidence/metro-desktop');
await mkdir(evidence, { recursive: true });
const metro = await startFixtureMetro();
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
try {
  const page = await application.firstWindow();
  const project = await connectProject(page);
  await connectApps(page, project);
  await openMetroPage(page);
  await verifyList(page, project);
  const pid = await verifyDetail(page);
  await verifyRowSelection(page.getByRole('table', { name: 'Metro servers' }));
  await verifyRowActionsDoNotSelect(page);
  await verifyPalette(page);
  await verifyStop(page, pid);
  await verifyForceStop(application, page, evidence);
  await verifyReconnectButton(application, page, evidence);
  await verifyForeignOccupant(page);
  await verifySavedEndpoint(page);
  await verifyMovePort(page);
  await verifySetupLink(page);
  for (const theme of ['light', 'dark']) await verifyTheme(page, theme);
  await verifyEmptyState(page, project);
  console.log('Metro page desktop smoke passed.');
} catch (error) {
  await captureWindow(application, await application.firstWindow(), join(evidence, 'failure.png'));
  throw error;
} finally {
  for (const logger of loggers) logger.disconnect();
  await application.close();
  metro.kill('SIGKILL');
  await rm(directory, { recursive: true, force: true });
}

async function metroAnswers() {
  try {
    const response = await fetch(`http://127.0.0.1:${METRO_PORT}/status`, {
      signal: AbortSignal.timeout(1000),
    });
    return (await response.text()).includes('packager-status:running');
  } catch {
    return false;
  }
}

async function startFixtureMetro() {
  const child = spawn(
    fixtureNode,
    ['node_modules/react-native/cli.js', 'start', '--port', String(METRO_PORT)],
    { cwd: fixtureRoot, stdio: 'ignore', env: { ...process.env, CI: 'false' } },
  );
  for (let attempt = 0; attempt < 180; attempt++) {
    if (await metroAnswers()) return child;
    await new Promise((done) => setTimeout(done, 500));
  }
  child.kill('SIGKILL');
  throw new Error('The fixture Metro did not start within 90 seconds.');
}

async function connectProject(page) {
  const root = join(directory, 'project');
  await mkdir(root);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'metro-ui', dependencies: { 'react-native': '0.70.15' } }),
  );
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, root);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  return (await page.evaluate(() => window.bkb.snapshot())).projects[0];
}

// An SDK app that reports it loaded its bundle from the fixture Metro. (Apps without an origin
// and several Metros per project are covered by unit tests.)
async function connectApps(page, project) {
  const { endpoint } = await page.evaluate(() => window.bkb.snapshot());
  const config = (id, name) => ({
    projectId: project.id,
    token: project.token,
    connection: { endpoint },
    app: { id, name },
  });
  loggers.push(
    createLogger({
      enabled: true,
      config: config('metro-ui', 'Origin App'),
      bundleOrigin: `http://127.0.0.1:${METRO_PORT}`,
    }),
  );
  for (const logger of loggers) logger.log('Ready');
  await expect
    .poll(async () => (await page.evaluate(() => window.bkb.snapshot())).targets.length)
    .toBe(1);
}

async function openMetroPage(page) {
  await navigateTo(page, 'Metro');
  await expect(page.getByRole('heading', { name: 'Metro', level: 1 })).toBeVisible();
  await expect(
    page.getByText('Metro servers on this Mac that BKB started, attached or reserved a port for.'),
  ).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Scanning ports' })).toHaveCount(0, {
    timeout: 20000,
  });
}

async function verifyList(page, project) {
  const table = page.getByRole('table', { name: 'Metro servers' });
  const row = table.locator('tr', { hasText: String(METRO_PORT) });
  await expect(row).toContainText('Not added to BKB');
  await expect(row).toContainText('rn-070');
  await expect(table.getByRole('rowheader', { name: 'Running', exact: true })).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Not running' })).toBeVisible();
  const reserved = (await page.evaluate(() => window.bkb.snapshot())).pairingFiles.find(
    (state) => state.workspaceId === project.workspaceId,
  ).metroPort;
  await expect(table.locator('tr', { hasText: String(reserved) })).toContainText('Port reserved');
  await expect(table.locator('tr', { hasText: String(reserved) })).toContainText('This project');
  const family = await row
    .locator('.ui-table-action')
    .evaluate((e) => getComputedStyle(e).fontFamily);
  expect(family).toContain('Geist Mono');
  await captureWindow(application, page, join(evidence, 'list.png'));
}

async function verifyDetail(page) {
  const table = page.getByRole('table', { name: 'Metro servers' });
  await table.getByRole('button', { name: String(METRO_PORT), exact: true }).click();
  const detail = page.getByRole('region', { name: 'Metro servers details' });
  await expect(detail).toContainText(`http://127.0.0.1:${METRO_PORT}`);
  await verifyDetailHeader(detail, {
    identity: `Port ${METRO_PORT}`,
    facts: ['Project', 'Endpoint', 'Process', 'Devices'],
    jump: false,
  });
  await captureDetailThemes(application, page, evidence, 'metro');
  await expect(detail).toContainText('fixtures/rn-070');
  await expect(detail).toContainText('cli.js');
  await expect(detail.getByText('Devices', { exact: true })).toBeVisible();
  await expect(detail).toContainText('Origin App (device not identified)');
  await expect(detail).not.toContainText('Apps connected');
  await expect(table.getByRole('columnheader', { name: 'Apps connected' })).toHaveCount(0);
  const pid = execFileSync('lsof', ['-nP', `-iTCP:${METRO_PORT}`, '-sTCP:LISTEN', '-t'])
    .toString()
    .trim()
    .split('\n')[0];
  await expect(detail).toContainText(`pid ${pid}`);
  await detail.getByRole('button', { name: `Copy http://127.0.0.1:${METRO_PORT}` }).click();
  expect(await application.evaluate(({ clipboard }) => clipboard.readText())).toBe(
    `http://127.0.0.1:${METRO_PORT}`,
  );
  await captureWindow(application, page, join(evidence, 'detail.png'));
  return pid;
}

// Pressing a row action or opening a row's menu must not select that row.
async function verifyRowActionsDoNotSelect(page) {
  const rows = page
    .getByRole('table', { name: 'Metro servers' })
    .locator('tbody tr.ui-table-row--selectable');
  const target = rows.last();
  const before = await target.getAttribute('data-selected');
  await target.getByRole('button', { name: /^More actions for the Metro/ }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await target.getAttribute('data-selected')).toBe(before);
}

async function verifyPalette(page) {
  await page.getByRole('button', { name: 'Search or run a command' }).click();
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette.getByRole('button', { name: 'Open Metro' })).toBeVisible();
  await expect(
    palette.getByRole('button', { name: `Stop Metro on port ${METRO_PORT}` }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
}

async function verifyStop(page, pid) {
  const stop = page.getByRole('button', { name: `Stop Metro on port ${METRO_PORT}` });
  await stop.click();
  const dialog = page.getByRole('dialog', { name: `Stop the Metro on port ${METRO_PORT}?` });
  await expect(dialog).toContainText('It was started outside BKB');
  await expect(dialog).toContainText(`pid ${pid}`);
  await expect(dialog).toContainText('lose Fast Refresh');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await captureWindow(application, page, join(evidence, 'stop-dialog.png'));
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(stop).toBeFocused();
  expect(await metroAnswers()).toBe(true);
  await stop.click();
  await dialog.getByRole('button', { name: 'Stop Metro' }).click();
  await expect.poll(metroAnswers, { timeout: 20000 }).toBe(false);
  const table = page.getByRole('table', { name: 'Metro servers' });
  await expect(table.locator('tr', { hasText: String(METRO_PORT) })).toHaveCount(0, {
    timeout: 20000,
  });
}

// A program that is not a Metro on a reserved port: shown by name and PID, never stopped.
async function verifyForeignOccupant(page) {
  const [project] = (await page.evaluate(() => window.bkb.snapshot())).projects;
  const reserved = (await page.evaluate(() => window.bkb.snapshot())).pairingFiles.find(
    (state) => state.workspaceId === project.workspaceId,
  ).metroPort;
  const stranger = createServer((_request, response) => response.end('not a metro'));
  await new Promise((done) => stranger.listen(reserved, '127.0.0.1', done));
  try {
    await page.getByRole('button', { name: 'Scan ports' }).click();
    const row = page.getByRole('table', { name: 'Metro servers' }).locator('tr', {
      hasText: String(reserved),
    });
    await expect(row).toContainText(/Used by/);
    await expect(row.getByRole('button', { name: /Stop/ })).toHaveCount(0);
    await captureWindow(application, page, join(evidence, 'occupied.png'));
  } finally {
    await new Promise((done) => stranger.close(done));
  }
}

// Attach Metro saves an endpoint; Reconnect and Forget act on it; Open in Console and Close
// details work from the detail pane.
async function verifySavedEndpoint(page) {
  const fake = createServer((_request, response) => {
    response.setHeader('x-react-native-project-root', join(directory, 'project'));
    response.end('packager-status:running');
  });
  await new Promise((done) => fake.listen(8117, '127.0.0.1', done));
  try {
    await page.getByRole('button', { name: 'Attach Metro', exact: true }).first().click();
    await page.getByLabel(/Metro endpoint for/).fill('http://127.0.0.1:8117');
    await page.getByRole('button', { name: 'Attach', exact: true }).click();
    const table = page.getByRole('table', { name: 'Metro servers' });
    const row = table.locator('tr', { hasText: '8117' });
    await expect(row).toContainText('Started outside BKB', { timeout: 20000 });
    await verifyRowMenu(page, row);
    await row.getByRole('button', { name: '8117', exact: true }).click();
    const detail = page.getByRole('region', { name: 'Metro servers details' });
    await detail.getByRole('button', { name: 'Open in Console' }).click();
    await expect(page.getByRole('searchbox', { name: 'Search logs' })).toHaveValue(/source:metro/);
    await navigateTo(page, 'Metro');
    await row.getByRole('button', { name: '8117', exact: true }).click();
    await detail.getByRole('button', { name: 'Close details' }).click();
    await expect(detail).toHaveCount(0);
    await forgetFromMenu(page, row);
  } finally {
    await new Promise((done) => fake.close(done));
  }
}

// Items are disabled while a scan runs, so the menu opens once it has finished.
async function openMenuByKeyboard(page, row) {
  const more = row.getByRole('button', { name: MENU_BUTTON });
  const menu = page.getByRole('menu', { name: MENU_BUTTON });
  // Items are disabled while a scan runs (the page scans when it opens), which drops the focus
  // they were given; open again until the first item holds it.
  await expect(async () => {
    if (await menu.isVisible()) await page.keyboard.press('Escape');
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem').first()).toBeFocused({ timeout: 1500 });
  }).toPass({ timeout: 20000 });
  return { more, menu };
}

// One primary icon action per row and the rest in a menu that works from the keyboard. Rows
// stay on one line (the status badge sets a 39px row; a wrapped one is 49px or more).
async function verifyRowMenu(page, row) {
  const table = page.getByRole('table', { name: 'Metro servers' });
  await expect(table.getByRole('columnheader', { name: 'Actions' })).toHaveCount(1);
  await expect(row.getByRole('button', { name: /^(Reconnect|Stop|Restart|Forget)/ })).toHaveCount(
    1,
  );
  const heights = await table
    .locator('tbody tr:not(.ui-table-group)')
    .evaluateAll((rows) =>
      rows.map((element) => Math.round(element.getBoundingClientRect().height)),
    );
  expect(Math.max(...heights), 'row heights ' + heights).toBeLessThanOrEqual(40);
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
  await verifyRowButtons(row);
  const { more, menu } = await openMenuByKeyboard(page, row);
  const items = menu.getByRole('menuitem');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(items.first()).toBeFocused();
  await captureWindow(application, page, join(evidence, 'row-menu.png'));
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();
  await expect(row.locator('.ui-table-action')).toHaveAttribute('aria-pressed', 'false');
  await openMenuByKeyboard(page, row);
  await menu.getByRole('menuitem', { name: 'Reconnect' }).click();
  await expect(row).toContainText('Started outside BKB');
}

// Stop is a compact outlined danger button with a solid square and its label, Reconnect the same
// shape in the secondary style, and the menu button a bordered 32px square; none overflows.
// (Measured only: this row's Metro is the smoke's own process, never stopped.)
async function verifyRowButtons(row) {
  for (const theme of ['dark', 'light']) {
    await row.page().evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await captureWindow(application, row.page(), join(evidence, `row-buttons-${theme}.png`));
  }
  const stop = row.getByRole('button', { name: 'Stop Metro on port 8117' });
  await expect(stop).toHaveText('Stop');
  const shape = await stop.evaluate((button) => {
    const box = button.getBoundingClientRect();
    const cell = button.closest('td');
    return {
      height: Math.round(box.height),
      border: getComputedStyle(button).borderTopWidth,
      fill: getComputedStyle(button.querySelector('path')).fill,
      fits: cell.scrollWidth <= cell.clientWidth,
    };
  });
  expect(shape).toMatchObject({ height: 32, border: '1px', fits: true });
  expect(shape.fill).not.toBe('none');
  const more = row.getByRole('button', { name: MENU_BUTTON });
  const square = await more.evaluate((button) => {
    const box = button.getBoundingClientRect();
    return {
      width: Math.round(box.width),
      height: Math.round(box.height),
      border: getComputedStyle(button).borderTopWidth,
    };
  });
  expect(square).toEqual({ width: 32, height: 32, border: '1px' });
}

// Forget is the last menu item, after a separator, and runs from the keyboard.
async function forgetFromMenu(page, row) {
  const { menu } = await openMenuByKeyboard(page, row);
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: 'Forget' })).toBeFocused();
  await page.keyboard.press('Enter');
  // The fake Metro still runs, so the scan lists it again, now as one BKB does not know.
  await expect(row).toContainText('Not added to BKB', { timeout: 20000 });
}

// Use another port moves metro.port in the project's bkb.config.json to the next free port.
async function verifyMovePort(page) {
  const [project] = (await page.evaluate(() => window.bkb.snapshot())).projects;
  const before = (await page.evaluate(() => window.bkb.snapshot())).pairingFiles.find(
    (state) => state.workspaceId === project.workspaceId,
  ).metroPort;
  const table = page.getByRole('table', { name: 'Metro servers' });
  await table.getByRole('button', { name: String(before), exact: true }).click();
  await page
    .getByRole('region', { name: 'Metro servers details' })
    .getByRole('button', { name: 'Use another port' })
    .click();
  await expect
    .poll(async () => {
      const state = (await page.evaluate(() => window.bkb.snapshot())).pairingFiles.find(
        (entry) => entry.workspaceId === project.workspaceId,
      );
      return state.metroPort;
    })
    .not.toBe(before);
}

async function verifySetupLink(page) {
  await navigateTo(page, 'Setup');
  await page.getByRole('button', { name: 'Manage Metro' }).click();
  await expect(page.getByRole('heading', { name: 'Metro', level: 1 })).toBeVisible();
}

async function verifyTheme(page, theme) {
  await navigateTo(page, 'Preferences');
  await page.getByLabel('Theme', { exact: true }).selectOption(theme);
  await navigateTo(page, 'Metro');
  await page.getByRole('table', { name: 'Metro servers' }).waitFor();
  const samples = await verifyRenderedContrast(page);
  expect(samples.length).toBeGreaterThan(0);
  const small = await page.evaluate(() => {
    const view = document.querySelector('.metro-view');
    const tiny = [];
    for (const element of view.querySelectorAll('*')) {
      const hasText = [...element.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (hasText && parseFloat(getComputedStyle(element).fontSize) < 14)
        tiny.push(element.tagName);
    }
    return tiny;
  });
  expect(small, 'text below 14px in ' + theme).toEqual([]);
  await captureWindow(application, page, join(evidence, 'metro-' + theme + '.png'));
}

// With the project removed its reserved port disappears from the list. The empty state itself
// can only show when no other Metro runs on this machine (a developer's own Metro is listed
// too, correctly), so it is checked only then.
async function verifyEmptyState(page, project) {
  const reserved = (await page.evaluate(() => window.bkb.snapshot())).pairingFiles.find(
    (state) => state.workspaceId === project.workspaceId,
  ).metroPort;
  await page.evaluate((id) => window.bkb.removeProject(id), project.workspaceId);
  await page.getByRole('button', { name: 'Scan ports' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Scanning ports' })).toHaveCount(0, {
    timeout: 20000,
  });
  const servers = (await page.evaluate(() => window.bkb.snapshot())).metroServers ?? [];
  expect(servers.some((server) => server.port === reserved)).toBe(false);
  if (servers.length) {
    console.log(`Empty state not exercised: ${servers.length} other Metro(s) run on this machine.`);
    return;
  }
  await expect(page.getByText('No Metro is running or saved')).toBeVisible();
  await expect(page.getByText('Connect starts the project’s Metro.')).toBeVisible();
  await captureWindow(application, page, join(evidence, 'empty.png'));
}
