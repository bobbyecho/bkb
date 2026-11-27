import { _electron as electron, expect } from '@playwright/test';
import { build } from 'esbuild';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { navigateTo } from './desktop-navigation.mjs';
import { captureWindow } from './theme-desktop-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
import {
  captureDetailThemes,
  verifyDetailHeader,
  verifyNarrowBack,
} from './detail-header-checks.mjs';
import { verifyRowSelection } from './table-row-checks.mjs';
import { verifyToolbarInset } from './tool-toolbar-checks.mjs';

// The Zustand tool in the real desktop app: a real zustand store tracked by the plugin build,
// the real SDK logger and agent, then the list, the detail, the filters, Clear and both themes.
process.env.BKB_WINDOW_MIN = '0';
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const { createStore } = require('zustand5/vanilla');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-zustand-ui-')));
// The plugin loads the installed @bkbdev/core at run time; here it is bundled from source with
// the core's preview module pointed at the SDK build.
const pluginBundle = join(directory, 'zustand-plugin.cjs');
await build({
  entryPoints: ['packages/plugins/zustand/src/index.ts'],
  outfile: pluginBundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  alias: { '@bkbdev/core/plugin': resolve('packages/sdk/dist/plugin.cjs') },
});
const { default: plugin, trackStore } = require(pluginBundle);
const evidence = resolve('.bkb-local/evidence/zustand-desktop');
await mkdir(evidence, { recursive: true });
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
let logger;
try {
  const page = await application.firstWindow();
  const project = await connectProject(page);
  const cart = startStore(project, await endpoint(page));
  await page.getByRole('button', { name: 'Zustand', exact: true }).waitFor();
  await navigateTo(page, 'Zustand');
  await verifyList(page, cart);
  await verifyDetail(page);
  await verifyRowSelection(page.getByRole('table', { name: 'Store updates' }));
  await verifyFilters(page);
  await verifySidebarUniform(page);
  await verifyToolbarInset(application, page, ['Console', 'Zustand'], evidence);
  for (const theme of ['light', 'dark']) await verifyTheme(page, theme);
  await verifyClear(page);
  for (const theme of ['light', 'dark']) await verifySetupPage(page, theme);
  await navigateTo(page, 'Zustand');
  await verifyDropped(page, cart);
  console.log('Zustand desktop smoke passed.');
} catch (error) {
  await captureWindow(application, await application.firstWindow(), join(evidence, 'failure.png'));
  throw error;
} finally {
  logger?.disconnect();
  await application.close();
  await rm(directory, { recursive: true, force: true });
}

async function endpoint(page) {
  return (await page.evaluate(() => window.bkb.snapshot())).endpoint;
}

async function connectProject(page) {
  const root = join(directory, 'project');
  await mkdir(root);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'zustand-ui', dependencies: { 'react-native': '0.70.15' } }),
  );
  await mkdir(join(root, 'src'));
  await writeFile(
    join(root, 'src/cart-store.ts'),
    'export const line = 1; // padding\n'.repeat(12),
  );
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, root);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  return (await page.evaluate(() => window.bkb.snapshot())).projects[0];
}

function startStore(project, serverEndpoint) {
  const cart = trackStore(
    createStore((set) => ({
      count: 0,
      items: [],
      token: 'a',
      label: '',
      bump: () => set((state) => ({ count: state.count + 1 })),
      addItem: (item) => set((state) => ({ items: [...state.items, item] })),
      setToken: (token) => set({ token }),
      rename: (label) => set({ label }),
    })),
    { variable: 'useCartStore', file: 'src/cart-store.ts', line: 7, column: 22 },
  );
  const config = {
    projectId: project.id,
    token: project.token,
    connection: { endpoint: serverEndpoint },
    app: { id: 'zustand-ui', name: 'Zustand UI' },
  };
  logger = createLogger({ enabled: true, config, ...plugin.extend({ config, native: {} }) });
  logger.log('Ready');
  return cart;
}

async function verifyList(page, cart) {
  const state = cart.getState();
  state.bump();
  state.bump();
  state.bump();
  state.addItem('milk');
  state.setToken('b');
  state.rename('hello');
  const table = page.getByRole('table', { name: 'Store updates' });
  await expect(table.getByRole('row')).toHaveCount(5);
  await expect(table.locator('tbody tr').first()).toContainText('bump ×3');
  await expect(table.locator('tbody tr').first()).toContainText('count 2 → 3');
  await expect(table).toContainText('items[0] added');
  await expect(table).toContainText('token (withheld) → (withheld)');
  await expect(table).not.toContainText('"b"');
  await page.screenshot({ path: join(evidence, 'list.png') });
}

async function verifyDetail(page) {
  const table = page.getByRole('table', { name: 'Store updates' });
  await table.getByRole('button', { name: /cart/ }).nth(1).click();
  const detail = page.getByRole('region', { name: 'Zustand details', exact: true });
  await verifyDetailHeader(detail, {
    identity: 'addItem',
    facts: ['Store', 'Time', 'Created in'],
    jump: true,
  });
  await captureDetailThemes(application, page, evidence, 'zustand');
  await verifyNarrowBack(application, page, {
    pane: 'Zustand',
    directory: evidence,
    name: 'zustand',
  });
  await navigateTo(page, 'Zustand');
  await table.getByRole('button', { name: /cart/ }).nth(1).click();
  await expect(detail).toContainText('src/cart-store.ts:7:22');
  const changes = detail.getByRole('table', { name: 'Store value changes' });
  await expect(changes).toContainText('items[0]');
  await expect(changes).toContainText('Added');
  await expect(changes).toContainText('None');
  await page.screenshot({ path: join(evidence, 'detail.png') });
  await verifyCurrentState(page, detail);
  await verifyOpenInEditor(page, detail);
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await expect(detail).toHaveCount(0);
}

async function verifyFilters(page) {
  const table = page.getByRole('table', { name: 'Store updates' });
  await page.getByLabel('Search store updates', { exact: true }).fill('token');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('Search store updates', { exact: true }).fill('nothing-matches');
  await expect(page.getByText('No matching updates')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(table.locator('tbody tr')).toHaveCount(4);
  await page.getByLabel('Store', { exact: true }).selectOption('cart');
  await expect(table.locator('tbody tr')).toHaveCount(4);
}

async function verifyTheme(page, theme) {
  await navigateTo(page, 'Preferences');
  await page.getByLabel('Theme', { exact: true }).selectOption(theme);
  await navigateTo(page, 'Zustand');
  await page.getByRole('table', { name: 'Store updates' }).waitFor();
  const samples = await verifyRenderedContrast(page);
  expect(samples.length).toBeGreaterThan(0);
  const small = await page.evaluate(() => {
    const view = document.querySelector('.zustand-view');
    const tiny = [];
    for (const element of view.querySelectorAll('*')) {
      if (
        !element.childNodes.length ||
        ![...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())
      )
        continue;
      const size = parseFloat(getComputedStyle(element).fontSize);
      if (size < 14) tiny.push(element.tagName + ' ' + size);
    }
    return tiny;
  });
  expect(small, 'text below 14px in ' + theme).toEqual([]);
  await captureWindow(application, page, join(evidence, 'zustand-' + theme + '.png'));
}

// A plugin the app does not report shows its set-up page: no title (the sidebar names it), the
// steps, an editor-like snippet whose Copy puts the added line on the clipboard.
async function verifySetupPage(page, theme) {
  await navigateTo(page, 'Preferences');
  await page.getByLabel('Theme', { exact: true }).selectOption(theme);
  await navigateTo(page, 'Re-renders');
  const setup = page.getByRole('region', { name: 'Re-renders setup' });
  await expect(setup).toBeVisible();
  await expect(setup.getByRole('heading', { level: 1 })).toHaveCount(0);
  await expect(setup.getByRole('heading', { level: 2 })).toHaveCount(4);
  await expect(setup).toContainText('Not detected');
  await expect(setup).toContainText('Waiting for the app');
  await setup.getByRole('button', { name: 'npm', exact: true }).click();
  await expect(setup.locator('.ui-code').first()).toContainText(
    'npm install -D @bkbdev/plugin-renders',
  );
  await setup.locator('.ui-code').first().getByRole('button', { name: 'Copy' }).click();
  await expect
    .poll(() => application.evaluate(({ clipboard }) => clipboard.readText()))
    .toBe('npm install -D @bkbdev/plugin-renders');
  await expect(setup.getByRole('button', { name: 'Copy file' })).toHaveCount(0);
  await setup.locator('.ui-code').nth(1).getByRole('button', { name: 'Copy' }).click();
  await expect
    .poll(() => application.evaluate(({ clipboard }) => clipboard.readText()))
    .toBe("    ['@bkbdev/core/babel', { bkbPlugins: ['@bkbdev/plugin-renders'] }],");
  await setup.getByRole('button', { name: 'pnpm', exact: true }).click();
  const samples = await verifyRenderedContrast(page);
  expect(samples.length).toBeGreaterThan(0);
  const small = await page.evaluate(() =>
    [...document.querySelector('.plugin-setup').querySelectorAll('*')]
      .filter(
        (element) =>
          [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim()) &&
          parseFloat(getComputedStyle(element).fontSize) < 14,
      )
      .map((element) => element.tagName),
  );
  expect(small, 'text below 14px on the set-up page in ' + theme).toEqual([]);
  await captureWindow(application, page, join(evidence, 'setup-' + theme + '.png'));
}

// A synchronous burst is more than the app keeps unsent, so BKB has to say the list has gaps.
async function verifyDropped(page, cart) {
  const note = page.getByRole('status').filter({ hasText: 'dropped in the app' });
  await expect(note).toHaveCount(0);
  for (let value = 0; value < 1500; value += 1) cart.setState({ count: 1000 + value });
  await expect(note).toBeVisible();
  await expect(note).toContainText('store updates were dropped');
  await page.screenshot({ path: join(evidence, 'dropped.png') });
}

async function verifyClear(page) {
  await page.getByRole('button', { name: 'Clear updates', exact: true }).click();
  await expect(page.getByText('No store updates yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear updates', exact: true })).toBeDisabled();
}

// An editor that only records how it was called, and a project file for it to point at.
async function standInEditor(page) {
  const output = join(directory, 'editor.txt');
  const executable = join(directory, 'editor.sh');
  await writeFile(executable, '#!/bin/sh\nprintf "%s\\n" "$@" > ' + "'" + output + "'" + '\n', {
    mode: 0o700,
  });
  await page.evaluate(
    (path) =>
      window.bkb.getNavigationSettings().then((state) =>
        window.bkb.saveNavigationSettings({
          ...state.preferences,
          editor: { kind: 'custom', executable: path, arguments: ['{file}', '{line}', '{column}'] },
        }),
      ),
    executable,
  );
  return output;
}

async function verifyOpenInEditor(page, detail) {
  const output = await standInEditor(page);
  await detail.getByRole('button', { name: 'Jump to code', exact: true }).click();
  await expect.poll(() => readFile(output, 'utf8').catch(() => '')).toContain('cart-store.ts');
  const [file, line, column] = (await readFile(output, 'utf8')).trim().split('\n');
  expect(file.endsWith('/project/src/cart-store.ts')).toBe(true);
  expect([line, column]).toEqual(['7', '22']);
}

// The detail also reads the store's state now: the data, without the actions, credentials hidden.
async function verifyCurrentState(page, detail) {
  const tree = detail.getByRole('list', { name: 'State of cart' });
  await expect(tree).toContainText('count');
  await expect(tree).toContainText('milk');
  await expect(tree).toContainText('[redacted]');
  await expect(tree).not.toContainText('addItem');
  await expect(tree).not.toContainText('bump');
  await detail.getByRole('button', { name: 'Refresh data', exact: true }).click();
  await expect(tree).toContainText('count');
}

// Plugin items in the sidebar look like the Runtime items: the same row height, text offset, type
// and weight, with the marker centred on the row and ending at the same inset as any other row.
async function verifySidebarUniform(page) {
  const rows = await page.evaluate(() => {
    const result = [];
    for (const group of document.querySelectorAll(
      'nav.nav-desktop .nav-group, .nav-desktop .nav-group',
    )) {
      for (const button of group.querySelectorAll('button.ui-button--navigation')) {
        const box = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        const range = document.createRange();
        range.selectNodeContents(button.firstChild);
        const text = range.getBoundingClientRect();
        const marker = button.querySelector('.nav-marker')?.getBoundingClientRect();
        result.push({
          group: group.getAttribute('aria-label'),
          label: button.firstChild.textContent,
          current: button.getAttribute('aria-current') === 'page',
          height: Math.round(box.height * 100) / 100,
          width: Math.round(box.width * 100) / 100,
          textLeft: Math.round((text.left - box.left) * 100) / 100,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          lineHeight: style.lineHeight,
          paddingRight: style.paddingRight,
          marker: marker
            ? {
                rightInset: Math.round((box.right - marker.right) * 100) / 100,
                centreOffset:
                  Math.round(
                    ((marker.top + marker.bottom) / 2 - (box.top + box.bottom) / 2) * 100,
                  ) / 100,
                height: Math.round(marker.height * 100) / 100,
              }
            : null,
        });
      }
    }
    return result;
  });
  const runtime = rows.filter((row) => row.group === 'Runtime');
  const plugins = rows.filter((row) => row.group === 'Plugins');
  expect(runtime.length).toBeGreaterThan(0);
  expect(plugins.length).toBe(3);
  const reference = runtime[0];
  const report = JSON.stringify({ reference, plugins }, null, 1);
  for (const row of [...runtime, ...plugins]) {
    expect(row.height, 'row height of ' + row.label + '\n' + report).toBe(reference.height);
    expect(row.width, 'row width of ' + row.label).toBe(reference.width);
    expect(row.textLeft, 'text offset of ' + row.label).toBe(reference.textLeft);
    expect(row.fontSize, 'font size of ' + row.label).toBe(reference.fontSize);
    expect(row.lineHeight, 'line height of ' + row.label).toBe(reference.lineHeight);
    if (!row.current) expect(row.fontWeight, 'weight of ' + row.label).toBe(reference.fontWeight);
  }
  const markers = plugins.filter((row) => row.marker);
  expect(markers.length).toBe(3);
  for (const row of markers) {
    expect(
      Math.abs(row.marker.centreOffset),
      'marker centring of ' + row.label + '\n' + report,
    ).toBeLessThanOrEqual(0.5);
    // The marker ends where the label of any row begins on the other side: equal insets.
    expect(row.marker.rightInset, 'marker inset of ' + row.label).toBe(reference.textLeft);
    expect(row.marker.height, 'marker height of ' + row.label).toBeLessThanOrEqual(20);
  }
}
