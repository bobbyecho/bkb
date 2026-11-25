import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { navigateTo, chooseRuntime } from './desktop-navigation.mjs';
import { verifyListDetail } from './detail-header-checks.mjs';
import { captureWindow, verifySelectGeometry } from './theme-desktop-checks.mjs';
import { verifyRenderedContrast } from './theme-control-checks.mjs';
// The product minimum window is larger than the narrow layouts these checks exercise.
process.env.BKB_WINDOW_MIN = '0';
// Results must not depend on the devices attached to this machine.
process.env.BKB_DEVICE_DISCOVERY = '0';
const require = createRequire(import.meta.url);
const { createLogger } = require('../packages/sdk/dist/index.cjs');
const { createRenderObserver, createRenderOverlay } = require('../packages/sdk/dist/renders.cjs');
const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-renders-ui-')));
const evidence = resolve('.bkb-local/evidence/renders-desktop');
await mkdir(evidence, { recursive: true });
const clients = [];
const application = await electron.launch({
  executablePath: electronPath,
  args: ['apps/desktop/dist/main.cjs'],
  env: { ...process.env, BKB_DATA_DIR: join(directory, 'state') },
});
try {
  const page = await application.firstWindow();
  // A project keeps one app runtime (the newest connection replaces the older), so two runtimes
  // need two projects.
  const projects = [await connectProject(page, 'left'), await connectProject(page, 'right')];
  for (const [index, name] of ['Left', 'Right'].entries())
    clients.push(await connectClient(page, projects[index], name));
  await selectRuntime(page, projects[0], clients[0]);
  await navigateTo(page, 'Re-renders');
  await inspectUpdates(page, clients[0]);
  await verifySource(page);
  await verifyLayout(page);
  await verifyControls(page, projects);
  await writeFile(
    join(evidence, 'result.json'),
    JSON.stringify(
      {
        passed: true,
        scope:
          'Electron UI + paired SDK observer with controlled commit hook; native overlay evidence is BKB-081',
        counts: true,
        history: true,
        source: true,
        targetCleanup: true,
        reset: true,
        clear: true,
        disconnectedHistory: true,
        themes: true,
        narrow: true,
        zoom: 2,
      },
      null,
      2,
    ),
  );
  console.log('Re-renders desktop acceptance passed.');
} catch (error) {
  await captureWindow(application, await application.firstWindow(), join(evidence, 'failure.png'));
  throw error;
} finally {
  for (const client of clients) {
    client.logger.disconnect();
    client.overlay.dispose();
    client.observer.dispose();
  }
  await application.close();
  await rm(directory, { recursive: true, force: true });
}
function snapshot(page) {
  return page.evaluate(() => window.bkb.snapshot());
}
async function connectProject(page, name) {
  const root = join(directory, name);
  await mkdir(root);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'renders-' + name, dependencies: { 'react-native': '0.70.15' } }),
  );
  await writeFile(join(root, 'App.tsx'), '// Controlled source fixture\nexport const count = 1;\n');
  await application.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] });
  }, root);
  await page.getByRole('button', { name: 'Add project', exact: true }).first().click();
  return (await snapshot(page)).projects.find((project) => project.root === root);
}
async function connectClient(page, project, name) {
  const root = { current: fiber('Parent', 0) };
  root.current.child = fiber('Counter', 0);
  root.current.child.sibling = fiber('Counter', 0);
  const hook = {
    renderers: new Map([[1, { version: '18.1.0' }]]),
    getFiberRoots: () => new Set([root]),
    onCommitFiberRoot() {},
    onCommitFiberUnmount() {},
  };
  const observer = createRenderObserver({
    enabled: true,
    target: { __REACT_DEVTOOLS_GLOBAL_HOOK__: hook },
  });
  const overlay = createRenderOverlay({ enabled: true, observer, measure: () => undefined });
  const initial = await snapshot(page);
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: initial.endpoint },
      app: { id: name, name },
    },
    renders: observer,
  });
  logger.log('Ready ' + name);
  await expect
    .poll(async () => (await snapshot(page)).targets.some((target) => target.name === name))
    .toBe(true);
  const runtime = (await snapshot(page)).targets.find((target) => target.name === name);
  return {
    logger,
    observer,
    overlay,
    runtime,
    commit(value) {
      const previous = root.current;
      root.current = {
        ...previous,
        alternate: previous,
        child: { ...previous.child, alternate: previous.child, memoizedProps: { value } },
      };
      hook.onCommitFiberRoot(1, root);
    },
  };
}
function fiber(name, value) {
  return {
    tag: 0,
    type: { name },
    flags: 1,
    memoizedProps: { value },
    memoizedState: null,
    _debugSource: { fileName: 'App.tsx', lineNumber: 2, columnNumber: 1 },
  };
}
async function selectRuntime(page, project, client) {
  await page.getByLabel('Project', { exact: true }).selectOption(project.workspaceId);
  await page.getByLabel('Device', { exact: true }).selectOption('all');
  await chooseRuntime(page, client.runtime.id);
}
async function inspectUpdates(page, client) {
  await page.getByRole('button', { name: 'Start tracking', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop tracking', exact: true })).toBeEnabled();
  client.commit(1);
  client.commit(2);
  const table = page.getByRole('table', { name: 'Component re-renders' });
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.locator('tbody tr').first()).toContainText('Counter');
  await table.getByRole('button', { name: /Counter/ }).press('Enter');
  const detail = page.getByRole('region', { name: 'Re-renders details', exact: true });
  await expect(detail.locator('dt:text-is("Re-renders") + dd')).toHaveText('2');
  await expect(detail).toContainText('Observed props change');
  await expect(detail.getByRole('table', { name: 'Component value changes' })).toContainText('1');
  await page.getByLabel('Retained commit', { exact: true }).selectOption({ index: 1 });
  await expect(detail.getByRole('table', { name: 'Component value changes' })).toContainText('0');
  await page.getByRole('button', { name: 'Close details', exact: true }).press('Enter');
  await expect(table.getByRole('button', { name: /Counter/ })).toBeFocused();
  await page.getByLabel('Filter components', { exact: true }).fill('missing');
  await expect(table).toContainText('No retained components');
  await page.getByLabel('Filter components', { exact: true }).fill('');
  await verifyListDetail(application, page, {
    table,
    detail,
    header: {
      facts: ['Re-renders', 'Mounts', 'Backend', 'Renderer', 'Defined in', 'Instance'],
      jump: true,
    },
    directory: evidence,
    name: 'renders',
    pane: 'Re-renders',
  });
  await page.getByLabel('Filter components', { exact: true }).fill('Counter');
  await table
    .getByRole('button', { name: /Counter/ })
    .first()
    .click();
}
async function verifySource(page) {
  const output = join(directory, 'editor.txt'),
    executable = join(directory, 'editor.sh');
  await writeFile(executable, '#!/bin/sh\nprintf "%s\\n" "$@" > ' + "'" + output + "'" + '\n', {
    mode: 0o700,
  });
  await page.evaluate(
    (executable) =>
      window.bkb.getNavigationSettings().then((state) =>
        window.bkb.saveNavigationSettings({
          ...state.preferences,
          editor: { kind: 'custom', executable, arguments: ['{file}', '{line}', '{column}'] },
        }),
      ),
    executable,
  );
  await page.getByRole('button', { name: 'Jump to code', exact: true }).click();
  await expect
    .poll(async () => readFile(output, 'utf8').catch(() => ''))
    .toContain('App.tsx\n2\n1');
}
async function verifyLayout(page) {
  const window = await application.browserWindow(page);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    await verifySelectGeometry(page);
    await verifyRenderedContrast(page);
    await captureWindow(application, page, join(evidence, theme + '.png'));
    await page.locator('.renders-view').evaluate((element) => {
      element.scrollTop = 0;
    });
    await captureWindow(application, page, join(evidence, theme + '-controls.png'));
  }
  await window.evaluate((browser) => browser.setContentSize(700, 800));
  await expect(page.getByRole('button', { name: 'Back to Re-renders', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Re-renders', exact: true }).click();
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2),
  );
  await verifySelectGeometry(page);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
  );
  const minimum = await page
    .locator('.renders-view *')
    .evaluateAll((elements) =>
      Math.min(
        ...elements
          .filter(
            (element) => element.getBoundingClientRect().height > 0 && element.textContent?.trim(),
          )
          .map((element) => parseFloat(getComputedStyle(element).fontSize)),
      ),
    );
  assert(minimum >= 14);
  await page.locator('.renders-view').scrollIntoViewIfNeeded();
  await captureWindow(application, page, join(evidence, 'narrow-zoom.png'));
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1),
  );
  await window.evaluate((browser) => browser.setContentSize(1280, 850));
}
async function verifyControls(page, projects) {
  await page.getByText('On-device highlights', { exact: true }).click();
  await expect(
    page.getByLabel('Highlight mode', { exact: true }).locator('option[value="flash"]'),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Apply highlights', exact: true }).click();
  await expect.poll(() => clients[0].overlay.state().mode).toBe('off');
  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Component re-renders' })).toContainText(
    'No retained components',
  );
  clients[0].commit(3);
  await expect(page.getByRole('table', { name: 'Component re-renders' })).toContainText('Counter');
  await page.getByRole('button', { name: 'Reset baseline', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Component re-renders' })).toContainText(
    'No retained components',
  );
  clients[0].commit(4);
  await expect(page.getByRole('table', { name: 'Component re-renders' })).toContainText('Counter');
  await selectRuntime(page, projects[1], clients[1]);
  await expect
    .poll(
      async () =>
        (await snapshot(page)).renders.find((session) => session.targetId === clients[0].runtime.id)
          ?.state.status,
    )
    .toBe('idle');
  await page.getByRole('button', { name: 'Start tracking', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop tracking', exact: true })).toBeEnabled();
  await navigateTo(page, 'Console');
  await expect
    .poll(
      async () =>
        (await snapshot(page)).renders.find((session) => session.targetId === clients[1].runtime.id)
          ?.state.status,
    )
    .toBe('idle');
  await expect(page.locator('.logs-view')).not.toContainText('renders.committed');
  await navigateTo(page, 'Re-renders');
  await page.getByRole('button', { name: 'Start tracking', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop tracking', exact: true })).toBeEnabled();
  clients[1].commit(1);
  await expect(page.getByRole('table', { name: 'Component re-renders' })).toContainText('Counter');
  clients[1].logger.disconnect();
  await expect(
    page.getByText('Runtime disconnected. Retained history is read-only.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('table', { name: 'Component re-renders' })).toContainText('Counter');
  await expect(page.getByRole('button', { name: 'Start tracking', exact: true })).toBeDisabled();
}
