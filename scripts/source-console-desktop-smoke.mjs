import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { navigateTo } from './desktop-navigation.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-source-ui-')));
const record = join(directory, 'editor.jsonl');
const executable = join(directory, 'editor.cjs');
await writeFile(
  executable,
  "require('node:fs').appendFileSync(process.argv[2], JSON.stringify({owner:process.argv[3],file:process.argv[4],line:process.argv[5],column:process.argv[6]})+'\\n');",
);
const roots = ['left', 'right'].map((name) => join(directory, name));
const servers = [];
const loggers = [];
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
try {
  const page = await application.firstWindow();
  for (const root of roots) {
    await mkdir(root);
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ name: 'same-name', dependencies: { 'react-native': '0.70.15' } }),
    );
    await writeFile(join(root, 'Source.tsx'), 'first line\nsecond line\n');
    await application.evaluate(({ dialog }, root) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [root] });
    }, root);
    await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  }
  await expect.poll(async () => (await snapshot(page)).projects.length).toBe(2);
  const initial = await snapshot(page);
  const projects = roots.map((root) => initial.projects.find((project) => project.root === root));
  for (const [index, project] of projects.entries()) {
    const endpoint = await metro(project.root);
    await page.evaluate(({ id, endpoint }) => window.bkb.addMetro(id, endpoint), {
      id: project.workspaceId,
      endpoint,
    });
    const logger = createLogger({
      enabled: true,
      projectId: project.id,
      connection: { endpoint: initial.endpoint, token: project.token },
      app: { id: 'com.example.same', name: 'Same runtime' },
    });
    loggers.push(logger);
    logger.log((index === 0 ? 'Left' : 'Right') + ' source failure', {
      stack: 'Error\n at fn (' + endpoint + '/index.bundle?platform=android:50:5)',
    });
  }
  await expect.poll(async () => (await snapshot(page)).events.length).toBe(2);
  await page.evaluate(async (editor) => {
    const state = await window.bkb.getNavigationSettings();
    await window.bkb.saveNavigationSettings({ ...state.preferences, editor });
  }, editor('global'));
  await page.getByLabel('Project', { exact: true }).selectOption(projects[0].workspaceId);
  await navigateTo(page, 'Preferences');
  const preferences = page.getByRole('region', { name: 'Project editor settings' });
  await preferences.getByLabel('Project editor behavior').selectOption('override');
  await preferences.getByLabel('Preferred editor').selectOption('custom');
  await preferences.getByLabel('Editor executable', { exact: true }).fill(process.execPath);
  await preferences
    .getByLabel('Editor arguments', { exact: true })
    .fill(JSON.stringify(editor('left').arguments));
  await preferences.getByRole('button', { name: 'Save project editor', exact: true }).click();
  await expect(preferences.getByText('Project editor saved.', { exact: true })).toBeVisible();
  await navigateTo(page, 'Console');
  await expect(page.getByRole('button', { name: /Right source failure/ })).toHaveCount(0);
  await resolveEvent(page, 'Left source failure');
  const open = page.getByRole('button', { name: /^Open .*Source\.tsx:2:3$/ });
  await open.click({ button: 'middle' });
  await expect.poll(async () => (await records()).length).toBe(1);
  assert.deepEqual((await records())[0], {
    owner: 'left',
    file: join(roots[0], 'Source.tsx'),
    line: '2',
    column: '3',
  });
  await writeFile(join(roots[0], 'Source.tsx'), 'first line\nchanged line\n');
  await open.click();
  await expect(
    page.getByText('Source changed. Resolve the event again.', { exact: true }),
  ).toBeVisible();
  assert.equal((await records()).length, 1);
  await page.getByLabel('Project', { exact: true }).selectOption(projects[1].workspaceId);
  await resolveEvent(page, 'Right source failure');
  const right = page.getByRole('button', { name: /^Open .*Source\.tsx:2:3$/ });
  await right.focus();
  await page.keyboard.press('Meta+Shift+Enter');
  await expect.poll(async () => (await records()).length).toBe(2);
  assert.equal((await records())[1].owner, 'global');
  assert.equal((await records())[1].file, join(roots[1], 'Source.tsx'));
  await verifyLayouts(page);
  await verifyReload(page, projects);
  await application.evaluate(({ app }) => {
    const agent = app
      .getAppMetrics()
      .find((metric) => metric.name === 'BKB Agent' || metric.serviceName === 'BKB Agent');
    if (!agent) throw new Error('Agent process metric not found.');
    process.kill(agent.pid, 'SIGKILL');
  });
  await expect(page.getByRole('status').filter({ hasText: /Agent stopped/ })).toBeVisible();
  await expect(page.getByLabel('Project', { exact: true })).toHaveCount(0);
  const started = Date.now();
  await assert.rejects(
    page.evaluate(() => window.bkb.snapshot()),
    /Agent stopped/,
  );
  assert(Date.now() - started < 3000, 'Stopped agent requests must fail promptly.');
  for (const logger of loggers)
    for (let index = 0; index < 500; index++) logger.log('offline capture', { index });
  assert(loggers.every((logger) => logger.getDroppedEventCount() > 0));
  console.log(
    'Source/Console desktop passed: two real SDK origins, project/global editor settings, Metro mapping, middle click, keyboard, stale source, reload, agent death, bounded offline capture, themes and zoom.',
  );
} finally {
  for (const logger of loggers) logger.disconnect();
  await application.close();
  for (const server of servers) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await rm(directory, { recursive: true, force: true });
}
function editor(owner) {
  return {
    kind: 'custom',
    executable: process.execPath,
    arguments: [executable, record, owner, '{file}', '{line}', '{column}'],
  };
}
function snapshot(page) {
  return page.evaluate(() => window.bkb.snapshot());
}
async function records() {
  try {
    return (await readFile(record, 'utf8'))
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}
async function metro(root) {
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify(
        request.url === '/symbolicate'
          ? { stack: [{ file: join(root, 'Source.tsx'), lineNumber: 2, column: 2 }] }
          : [],
      ),
    );
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}
async function resolveEvent(page, name) {
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('button', { name: 'Resolve source locations', exact: true }).click();
  await expect(
    page.getByText('Resolved using the current Metro source map. Earlier builds may differ.', {
      exact: true,
    }),
  ).toBeVisible();
}
async function verifyLayouts(page) {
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
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
        false,
      );
      await captureWindow(
        application,
        page,
        `.bkb-local/evidence/source-console-${theme}-${width}.png`,
      );
    }
  }
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2),
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
  );
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1),
  );
}

async function verifyReload(page, projects) {
  await page.reload();
  await expect(page.getByLabel('Project', { exact: true })).toBeVisible();
  const state = await snapshot(page);
  assert.equal(state.events.length, 2, 'Renderer reload must not replay duplicate SDK events.');
  for (const project of projects) {
    const events = state.events.filter((event) => event.workspaceId === project.workspaceId);
    assert.equal(events.length, 1);
    const target = state.targets.find((target) => target.id === events[0].targetId);
    assert.equal(target.workspaceId, project.workspaceId);
    assert.equal(target.runtimeInstanceId, events[0].runtimeInstanceId);
  }
  const settings = await page.evaluate(() => window.bkb.getNavigationSettings());
  assert.equal(settings.preferences.projectEditors[0].workspaceId, projects[0].workspaceId);
  assert.deepEqual(settings.preferences.projectEditors[0].editor, editor('left'));
}
