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

// The React Query tool in the real desktop app: a real query client tracked by the plugin build,
// the real SDK logger and agent. Queries, detail with data, Refetch and Invalidate through the
// socket, the timeline, filters, Clear and both themes.
process.env.BKB_WINDOW_MIN = '0';
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const { QueryClient, QueryObserver, MutationObserver } = require('query-core5');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-query-ui-')));
const evidence = resolve('.bkb-local/evidence/react-query-desktop');
await mkdir(evidence, { recursive: true });
const pluginBundle = join(directory, 'react-query-plugin.cjs');
await build({
  entryPoints: ['packages/plugins/react-query/src/index.ts'],
  outfile: pluginBundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  alias: { '@bkbdev/core/plugin': resolve('packages/sdk/dist/plugin.cjs') },
});
const { default: plugin, trackQueryClient } = require(pluginBundle);
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
const counts = { todos: 0, user: 0 };
const stops = [];
let logger;
try {
  const page = await application.firstWindow();
  const project = await connectProject(page);
  await startApp(project, (await page.evaluate(() => window.bkb.snapshot())).endpoint);
  await page.getByRole('button', { name: 'React Query', exact: true }).waitFor();
  await navigateTo(page, 'React Query');
  await verifyQueries(page);
  await verifyDetail(page);
  await verifyRowSelection(queriesTable(page));
  await queryButton(page, "['user', 'me']").click();
  await verifyDetailHeader(detail(page), {
    identity: "['user', 'me']",
    facts: ['Client', 'Observers', 'Fetched', 'Updated', 'Created in'],
    jump: true,
  });
  await captureDetailThemes(application, page, evidence, 'react-query');
  await verifyNarrowBack(application, page, {
    pane: 'React Query',
    directory: evidence,
    name: 'react-query',
  });
  await navigateTo(page, 'React Query');
  await queryButton(page, "['user', 'me']").click();
  await verifyActions(page);
  await verifyDisabled(page);
  await verifyTimeline(page);
  await verifyFilterAndClear(page);
  await verifyToolbarHeights(page);
  await verifyToolbarInset(application, page, ['Console', 'React Query'], evidence);
  for (const theme of ['light', 'dark']) await verifyTheme(page, theme);
  await verifySecondClient(page);
  console.log('React Query desktop smoke passed.');
} catch (error) {
  await captureWindow(application, await application.firstWindow(), join(evidence, 'failure.png'));
  throw error;
} finally {
  for (const stop of stops) stop();
  logger?.disconnect();
  await application.close();
  await rm(directory, { recursive: true, force: true });
}

async function connectProject(page) {
  const root = join(directory, 'project');
  await mkdir(root);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'query-ui', dependencies: { 'react-native': '0.70.15' } }),
  );
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'src/client.ts'), 'export const line = 1; // padding\n'.repeat(12));
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, root);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  return (await page.evaluate(() => window.bkb.snapshot())).projects[0];
}

async function startApp(project, serverEndpoint) {
  const client = trackQueryClient(new QueryClient(), {
    variable: 'queryClient',
    file: 'src/client.ts',
    line: 4,
    column: 22,
  });
  const observe = (options) => stops.push(new QueryObserver(client, options).subscribe(() => {}));
  observe({
    queryKey: ['todos', { page: 1 }],
    staleTime: 60000,
    queryFn: async () => {
      counts.todos += 1;
      return [{ id: 1, title: 'Buy milk' }];
    },
  });
  observe({
    queryKey: ['user', 'me'],
    staleTime: 60000,
    queryFn: async () => {
      counts.user += 1;
      return { name: 'Ada', password: 'hunter2', roles: ['admin'] };
    },
  });
  observe({ queryKey: ['bad'], retry: false, queryFn: () => Promise.reject(new Error('boom')) });
  observe({ queryKey: ['off'], enabled: false, queryFn: async () => 1 });
  client.setQueryData(['loose'], { seeded: true });
  await new MutationObserver(client, {
    mutationKey: ['addTodo'],
    mutationFn: async () => 1,
  }).mutate({ title: 'Buy milk' });
  const config = {
    projectId: project.id,
    token: project.token,
    connection: { endpoint: serverEndpoint },
    app: { id: 'query-ui', name: 'Query UI' },
  };
  logger = createLogger({ enabled: true, config, ...plugin.extend({ config, native: {} }) });
  logger.log('Ready');
}

function queriesTable(page) {
  return page.getByRole('table', { name: 'Queries', exact: true });
}
function detail(page) {
  return page.getByRole('region', { name: 'React Query details', exact: true });
}
function queryButton(page, key) {
  return queriesTable(page).getByRole('button', { name: key });
}

async function verifyQueries(page) {
  const table = queriesTable(page);
  await expect(table.locator('tbody tr')).toHaveCount(5);
  await expect(table).toContainText("['todos', { page: 1 }]");
  await expect(table).toContainText("['user', 'me']");
  await expect(table.locator('tr', { hasText: "['bad']" })).toContainText('Error');
  await expect(table.locator('tr', { hasText: "['loose']" })).toContainText('Inactive');
  await expect(table.locator('tr', { hasText: "['off']" })).toContainText('Idle');
  await expect(table.locator('tr', { hasText: "['user', 'me']" })).toContainText('Fresh');
  await page.screenshot({ path: join(evidence, 'queries.png') });
}

async function verifyDetail(page) {
  await queryButton(page, "['user', 'me']").click();
  await expect(detail(page)).toContainText("['user', 'me']");
  const tree = detail(page).getByRole('list', { name: 'Query data' });
  await expect(tree).toContainText('Ada');
  await expect(tree).toContainText('admin');
  await expect(tree).not.toContainText('hunter2');
  await expect(tree).toContainText('[redacted]');
  await verifyTreeControls(page, tree);
  await verifyOpenInEditor(page);
  await page.screenshot({ path: join(evidence, 'detail.png') });
}

// The data tree folds and unfolds, Refresh data reads again, Close details hides the pane.
async function verifyTreeControls(page, tree) {
  const roles = tree.locator('summary', { hasText: 'roles' });
  const admin = tree.getByText('"admin"');
  await expect(admin).toBeVisible();
  await roles.click();
  await expect(admin).toBeHidden();
  await roles.click();
  await expect(admin).toBeVisible();
  await detail(page).getByRole('button', { name: 'Refresh data', exact: true }).click();
  await expect(tree).toContainText('Ada');
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await expect(detail(page)).toHaveCount(0);
  await queryButton(page, "['user', 'me']").click();
  await expect(detail(page)).toBeVisible();
}

async function verifyActions(page) {
  const before = counts.user;
  await detail(page).getByRole('button', { name: 'Refetch', exact: true }).click();
  await expect(detail(page)).toContainText('Refetch started.');
  await expect.poll(() => counts.user).toBe(before + 1);
  await detail(page).getByRole('button', { name: 'Invalidate', exact: true }).click();
  await expect(detail(page)).toContainText('Invalidated. The query is refetching.');
  await expect.poll(() => counts.user).toBe(before + 2);
  await expect(detail(page).getByRole('heading', { name: 'Recent events' })).toBeVisible();
  await expect(detail(page)).toContainText('Refetch requested from BKB');
  expect(counts.todos).toBe(1);
}

async function verifyDisabled(page) {
  await queryButton(page, "['loose']").click();
  const refetch = detail(page).getByRole('button', { name: 'Refetch', exact: true });
  await expect(refetch).toBeDisabled();
  await expect(refetch).toHaveAttribute('title', /no query function/);
  await expect(detail(page).getByRole('button', { name: 'Invalidate', exact: true })).toBeEnabled();
  await queryButton(page, "['off']").click();
  await expect(detail(page).getByRole('button', { name: 'Refetch', exact: true })).toBeDisabled();
}

async function verifyTimeline(page) {
  await page
    .getByRole('group', { name: 'React Query view' })
    .getByRole('button', { name: 'Timeline' })
    .click();
  const table = page.getByRole('table', { name: 'React Query timeline' });
  await expect(table).toContainText('Fetch started');
  await expect(table).toContainText('Succeeded');
  await expect(table).toContainText('Failed');
  await expect(table).toContainText('boom');
  await expect(table).toContainText('Refetch requested from BKB');
  await expect(table).toContainText('Invalidated from BKB');
  await expect(table).toContainText('addTodo');
  await page.screenshot({ path: join(evidence, 'timeline.png') });
  await page
    .getByRole('group', { name: 'React Query view' })
    .getByRole('button', { name: 'Queries' })
    .click();
}

async function verifyFilterAndClear(page) {
  const table = queriesTable(page);
  await page.getByLabel('Query status', { exact: true }).selectOption('error');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('Search queries', { exact: true }).fill('nothing-matches');
  await expect(page.getByText('No matching queries')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(table.locator('tbody tr')).toHaveCount(5);
  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  await expect(table.locator('tbody tr')).toHaveCount(5);
  await page
    .getByRole('group', { name: 'React Query view' })
    .getByRole('button', { name: 'Timeline' })
    .click();
  await expect(page.getByText('No history yet')).toBeVisible();
  await page
    .getByRole('group', { name: 'React Query view' })
    .getByRole('button', { name: 'Queries' })
    .click();
}

// The Queries | Timeline control is as tall as the search, the selects and Clear beside it.
async function verifyToolbarHeights(page) {
  await navigateTo(page, 'React Query');
  const heights = await page.evaluate(() => {
    const toolbar = document.querySelector('.react-query-view .ui-toolbar');
    const height = (element) => Math.round(element.getBoundingClientRect().height);
    return {
      search: height(toolbar.querySelector('input')),
      segmented: height(toolbar.querySelector('.ui-segmented')),
      clear: height(
        [...toolbar.querySelectorAll('button')].find((b) =>
          /Clear/.test(b.getAttribute('aria-label') + b.textContent),
        ),
      ),
    };
  });
  expect(heights).toEqual({ search: 36, segmented: 36, clear: 36 });
  await captureWindow(application, page, join(evidence, 'toolbar-segmented.png'));
}

async function verifyTheme(page, theme) {
  await navigateTo(page, 'Preferences');
  await page.getByLabel('Theme', { exact: true }).selectOption(theme);
  await navigateTo(page, 'React Query');
  await queryButton(page, "['user', 'me']").click();
  await expect(detail(page).getByRole('list', { name: 'Query data' })).toContainText('Ada');
  const samples = await verifyRenderedContrast(page);
  expect(samples.length).toBeGreaterThan(0);
  const small = await page.evaluate(() => {
    const tiny = [];
    for (const element of document.querySelector('.react-query-view').querySelectorAll('*')) {
      const hasText = [...element.childNodes].some(
        (node) => node.nodeType === 3 && node.textContent.trim(),
      );
      if (hasText && parseFloat(getComputedStyle(element).fontSize) < 14)
        tiny.push(element.tagName);
    }
    return tiny;
  });
  expect(small, 'text below 14px in ' + theme).toEqual([]);
  await captureWindow(application, page, join(evidence, 'react-query-' + theme + '.png'));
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

async function verifyOpenInEditor(page) {
  const output = await standInEditor(page);
  await detail(page).getByRole('button', { name: 'Jump to code', exact: true }).click();
  await expect.poll(() => readFile(output, 'utf8').catch(() => '')).toContain('client.ts');
  const [file, line, column] = (await readFile(output, 'utf8')).trim().split('\n');
  expect(file.endsWith('/project/src/client.ts')).toBe(true);
  expect([line, column]).toEqual(['4', '22']);
}

// A second client asking for the same key: told apart by a Client column and a client filter,
// each with its own data.
async function verifySecondClient(page) {
  await navigateTo(page, 'React Query');
  await expect(page.getByLabel('Query client', { exact: true })).toHaveCount(0);
  const admin = trackQueryClient(new QueryClient(), {
    variable: 'adminClient',
    file: 'src/client.ts',
    line: 8,
    column: 20,
  });
  stops.push(
    new QueryObserver(admin, {
      queryKey: ['user', 'me'],
      staleTime: 60000,
      queryFn: async () => ({ name: 'Grace', roles: ['root'] }),
    }).subscribe(() => {}),
  );
  const table = queriesTable(page);
  await expect(table.locator('tbody tr')).toHaveCount(6);
  await expect(table.getByRole('columnheader', { name: 'Client' })).toBeVisible();
  await page.getByLabel('Query client', { exact: true }).selectOption('adminClient');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await queryButton(page, "['user', 'me']").click();
  await expect(detail(page).getByRole('list', { name: 'Query data' })).toContainText('Grace');
  await expect(detail(page).getByRole('list', { name: 'Query data' })).not.toContainText('Ada');
  await page.screenshot({ path: join(evidence, 'two-clients.png') });
}
