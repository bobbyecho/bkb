import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { navigateTo, chooseRuntime } from './desktop-navigation.mjs';
import { verifyListDetail } from './detail-header-checks.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
import { networkFixtureServer } from './network-fixture-server.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const {
  installNetworkCapture,
  createNetworkReporter,
  javascriptCoverage,
} = require('../packages/sdk/dist/network.cjs');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-network-ui-')));
const evidence = resolve('.bkb-local/evidence/network-desktop');
await mkdir(evidence, { recursive: true });
const servers = [await networkFixtureServer(), await networkFixtureServer()];
const loggers = [];
const captures = [];
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
try {
  const page = await application.firstWindow();
  const projects = await connectProjects(page);
  const clients = [];
  for (const [index, project] of projects.entries())
    clients.push(await connectRuntime(page, project, index));
  await traffic(clients[0], servers[0]);
  await traffic(clients[1], servers[1]);
  await selectRuntime(page, projects[0], clients[0]);
  await navigateTo(page, 'Network');
  await inspectRequests(page, servers[0]);
  await verifyScopeAndControls(page, projects, clients);
  await verifyLayout(page);
  await writeFile(
    join(evidence, 'result.json'),
    JSON.stringify(
      {
        passed: true,
        traffic: ['JSON POST', 'HTTP 503', 'redirect', 'failed connection', 'stream'],
        isolation: ['workspace', 'runtime', 'device filter', 'Metro filter'],
        pause: true,
        clearIsolated: true,
        themes: true,
        keyboard: true,
        zoom: 2,
        minimumFont: 14,
        hits: servers.map((server) =>
          server.hits
            .filter((hit) =>
              ['/json', '/error', '/redirect', '/fail', '/stream'].some((path) =>
                hit.path.startsWith(path),
              ),
            )
            .map((hit) => ({ method: hit.method, path: hit.path.split('?')[0] })),
        ),
      },
      null,
      2,
    ),
  );
  console.log('Network desktop acceptance passed.');
} catch (error) {
  const page = await application.firstWindow();
  await captureWindow(application, page, join(evidence, 'failure.png'));
  throw error;
} finally {
  for (const capture of captures) capture.dispose();
  for (const logger of loggers) logger.disconnect();
  await application.close();
  for (const server of servers) await server.close();
  await rm(directory, { recursive: true, force: true });
}
async function connectProjects(page) {
  for (const name of ['left', 'right']) {
    const root = join(directory, name);
    await mkdir(root);
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ name: 'network-' + name, dependencies: { 'react-native': '0.70.15' } }),
    );
    await application.evaluate(({ dialog }, root) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] });
    }, root);
    await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  }
  return (await snapshot(page)).projects;
}
async function connectRuntime(page, project, index) {
  const initial = await snapshot(page);
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: initial.endpoint },
      app: { id: 'network.app.' + index, name: 'Network runtime ' + index },
    },
  });
  loggers.push(logger);
  const reporter = createNetworkReporter(logger);
  const target = { fetch, Request: globalThis.Request, URL };
  const capture = installNetworkCapture({ enabled: true, target, onEvent: reporter.onEvent });
  captures.push(capture);
  reporter.reportCoverage(javascriptCoverage(capture));
  logger.log('Console remains independent', { value: 'visible' });
  await expect.poll(() => logger.getConnectionState()).toBe('connected');
  await expect
    .poll(
      async () =>
        (await snapshot(page)).targets.filter(
          (target) =>
            target.workspaceId === project.workspaceId &&
            target.name === 'Network runtime ' + index,
        ).length,
    )
    .toBe(1);
  const runtime = (await snapshot(page)).targets.find(
    (target) =>
      target.workspaceId === project.workspaceId && target.name === 'Network runtime ' + index,
  );
  return { target, logger, runtime };
}
async function traffic(client, server) {
  const body = JSON.stringify({ safe: 'visible input', password: 'fixture-secret' });
  const response = await client.target.fetch(server.endpoint + '/json?token=private', {
    method: 'POST',
    headers: { Authorization: 'Bearer fixture-secret', 'Content-Type': 'application/json' },
    body,
  });
  assert.equal(response.bodyUsed, false);
  assert((await response.text()).includes('visible response'));
  assert.equal((await client.target.fetch(server.endpoint + '/error')).status, 503);
  const redirected = await client.target.fetch(server.endpoint + '/redirect');
  assert.equal(redirected.redirected, true);
  await redirected.text();
  await assert.rejects(client.target.fetch(server.endpoint + '/fail'));
  const streamed = await client.target.fetch(server.endpoint + '/stream');
  assert.equal(streamed.bodyUsed, false);
  assert.equal((await streamed.json()).message, 'stream preserved');
  assert.equal(server.hits.filter((hit) => hit.method === 'POST')[0].body, body);
}
function snapshot(page) {
  return page.evaluate(() => window.bkb.snapshot());
}
async function selectRuntime(page, project, client) {
  await page.getByLabel('Project', { exact: true }).selectOption(project.workspaceId);
  await page.getByLabel('Device', { exact: true }).selectOption('all');
  await chooseRuntime(page, client.runtime.id);
}
// Method and status are separate, coloured columns; there is no Transport column.
async function verifyRequestTones(page, server) {
  const table = page.getByRole('table', { name: 'Network requests' });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Method',
    'URL',
    'Status',
    'Size',
    'Duration',
  ]);
  const row = (path) =>
    table.getByRole('row').filter({
      has: page.getByRole('button', { name: 'GET ' + server.endpoint + path, exact: true }),
    });
  await expect(row('/error').locator('td').nth(0).locator('.ui-tone--success')).toHaveText('GET');
  await expect(row('/error').locator('td').nth(2).locator('.ui-tone--danger')).toHaveText('503');
  await expect(row('/fail').locator('td').nth(2).locator('.ui-tone--danger')).toBeVisible();
}
async function inspectRequests(page, server) {
  await expect(
    page.getByRole('button', { name: 'POST ' + server.endpoint + '/json', exact: true }),
  ).toBeVisible();
  await captureWindow(application, page, join(evidence, 'requests.png'));
  const request = page.getByRole('button', {
    name: 'POST ' + server.endpoint + '/json',
    exact: true,
  });
  await request.focus();
  await request.press('Enter');
  const detail = page.getByRole('region', { name: 'Network details', exact: true });
  await expect(detail.getByLabel('Request body preview')).toContainText('visible input');
  await expect(detail.getByLabel('Request body preview')).toContainText('[redacted]');
  await expect(detail).not.toContainText('fixture-secret');
  await expect(detail).toContainText('Stream body is not read');
  await captureWindow(application, page, join(evidence, 'request-details.png'));
  await page.getByRole('button', { name: 'Close details', exact: true }).press('Enter');
  await expect(request).toBeFocused();
  await verifyListDetail(application, page, {
    table: page.getByRole('table', { name: 'Network requests' }),
    detail,
    header: { facts: ['URL', 'Duration', 'Time'], jump: false },
    directory: evidence,
    name: 'network',
    pane: 'Network',
  });
  await page.getByLabel('Request status', { exact: true }).selectOption('errors');
  await expect(
    page.getByRole('button', { name: 'GET ' + server.endpoint + '/error', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'GET ' + server.endpoint + '/fail', exact: true }),
  ).toBeVisible();
  await verifyRequestTones(page, server);
  await page.getByLabel('Request status', { exact: true }).selectOption('all');
  await page.getByLabel('Sort requests', { exact: true }).selectOption('slowest');
  await page.getByLabel('Search requests', { exact: true }).fill('/redirect');
  await page
    .getByRole('button', { name: 'GET ' + server.endpoint + '/redirect', exact: true })
    .click();
  await expect(detail).toContainText('(redirected)');
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await page.getByLabel('Search requests', { exact: true }).fill('');
}
async function verifyScopeAndControls(page, projects, clients) {
  await page.getByRole('button', { name: 'Pause capture', exact: true }).click();
  await clients[0].target.fetch(servers[0].endpoint + '/paused');
  await expect(
    page.getByRole('button', { name: 'GET ' + servers[0].endpoint + '/paused', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Resume capture', exact: true }).click();
  // Pause drops what happens meanwhile; capture continues after Resume.
  await expect(
    page.getByRole('button', { name: 'GET ' + servers[0].endpoint + '/paused', exact: true }),
  ).toHaveCount(0);
  await clients[0].target.fetch(servers[0].endpoint + '/after-pause');
  await expect(
    page.getByRole('button', { name: 'GET ' + servers[0].endpoint + '/after-pause', exact: true }),
  ).toBeVisible();
  await page.evaluate(({ id, endpoint }) => window.bkb.addMetro(id, endpoint), {
    id: projects[0].workspaceId,
    endpoint: servers[0].endpoint,
  });
  await expect(page.getByLabel('Metro', { exact: true })).toHaveCount(0);
  await chooseRuntime(page, clients[0].runtime.id);
  await expect(
    page.getByRole('button', { name: 'POST ' + servers[0].endpoint + '/json', exact: true }),
  ).toBeVisible();
  await selectRuntime(page, projects[1], clients[1]);
  await expect(
    page.getByRole('button', { name: 'POST ' + servers[0].endpoint + '/json', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'POST ' + servers[1].endpoint + '/json', exact: true }),
  ).toBeVisible();
  clients[1].logger.disconnect();
  // The disconnected runtime stays selected and its retained history stays readable.
  await expect(
    page.getByRole('button', { name: 'POST ' + servers[1].endpoint + '/json', exact: true }),
  ).toBeVisible();
  await selectRuntime(page, projects[0], clients[0]);
  await page.getByRole('button', { name: 'Clear requests', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No requests yet', exact: true })).toBeVisible();
  const state = await snapshot(page);
  assert(
    state.events.some(
      (event) => event.workspaceId === projects[0].workspaceId && event.channel === 'custom',
    ),
  );
  assert(
    state.events.some(
      (event) => event.workspaceId === projects[1].workspaceId && event.channel === 'bkb.network',
    ),
  );
  await clients[0].target.fetch(servers[0].endpoint + '/after-clear');
}
async function verifyLayout(page) {
  await expect(
    page.getByRole('button', { name: 'GET ' + servers[0].endpoint + '/after-clear', exact: true }),
  ).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    await verifyRenderedContrast(page);
    await verifySelectGeometry(page);
    await captureWindow(application, page, join(evidence, theme + '.png'));
  }
  await application.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.setSize(960, 800);
    win.webContents.setZoomFactor(2);
  });
  await page
    .getByRole('button', { name: 'GET ' + servers[0].endpoint + '/after-clear', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Back to Network', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Network', exact: true }).press('Enter');
  const minimum = await page
    .locator('.network-view *')
    .evaluateAll((elements) =>
      Math.min(
        ...elements
          .filter((e) => e.getBoundingClientRect().height > 0 && e.textContent?.trim())
          .map((e) => parseFloat(getComputedStyle(e).fontSize)),
      ),
    );
  assert(minimum >= 14);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
  );
  await captureWindow(application, page, join(evidence, 'zoom.png'));
}
