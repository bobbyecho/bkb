import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { metroScanIdle } from './desktop-navigation.mjs';
import { captureWindow } from './theme-desktop-checks.mjs';

// The row buttons that need a Metro in a particular state, without a device: Reconnect (a saved
// endpoint that does not answer) and Force stop (a real Metro-like process that ignores SIGTERM).

async function freePort(candidates) {
  for (const port of candidates) {
    const free = await new Promise((done) => {
      const server = createServer();
      server.once('error', () => done(false));
      server.listen(port, '127.0.0.1', () => server.close(() => done(true)));
    });
    if (free) return port;
  }
  throw new Error('No free Metro port in ' + candidates.join(', '));
}

async function captureBothThemes(application, page, evidence, name) {
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await captureWindow(application, page, join(evidence, `${name}-${theme}.png`));
  }
}

const rowOf = (page, port) =>
  page.getByRole('table', { name: 'Metro servers' }).locator('tr', { hasText: String(port) });

async function buttonShape(button) {
  return button.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const cell = element.closest('td');
    return {
      height: Math.round(box.height),
      border: getComputedStyle(element).borderTopWidth,
      fits: cell.scrollWidth <= cell.clientWidth,
    };
  });
}

export async function verifyReconnectButton(application, page, evidence) {
  const port = await freePort([8115, 8114, 8113, 8112]);
  await metroScanIdle(page);
  await page.getByRole('button', { name: 'Attach Metro', exact: true }).first().click();
  await page.getByLabel(/Metro endpoint/).fill(`http://127.0.0.1:${port}`);
  await page.getByRole('button', { name: 'Attach', exact: true }).click();
  // Nothing answers there: the endpoint is saved and the attach reports that.
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  const row = rowOf(page, port);
  const reconnect = row.getByRole('button', {
    name: `Reconnect Metro on port ${port}`,
    exact: true,
  });
  await expect(reconnect).toHaveText('Reconnect');
  expect(await buttonShape(reconnect)).toEqual({ height: 32, border: '1px', fits: true });
  await expect(row.getByRole('button', { name: /^Stop/ })).toHaveCount(0);
  await captureBothThemes(application, page, evidence, 'row-reconnect');
  await reconnect.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await row.getByRole('button', { name: `More actions for the Metro on port ${port}` }).click();
  await page.getByRole('menuitem', { name: 'Forget' }).click();
  await expect(row).toHaveCount(0, { timeout: 20000 });
}

// A Metro that answers as a packager but ignores SIGTERM, started and killed by this script.
function startStubbornMetro(port) {
  const source = `
    process.on('SIGTERM', () => {});
    require('http').createServer((request, response) => {
      response.setHeader('x-react-native-project-root', process.cwd());
      response.end('packager-status:running');
    }).listen(${port}, '127.0.0.1');`;
  return spawn(process.execPath, ['-e', source], { stdio: 'ignore' });
}

export async function verifyForceStop(application, page, evidence) {
  const port = await freePort([8116, 8111, 8110, 8109]);
  const child = startStubbornMetro(port);
  try {
    await expect
      .poll(() =>
        fetch(`http://127.0.0.1:${port}/status`)
          .then((response) => response.text())
          .catch(() => ''),
      )
      .toBe('packager-status:running');
    await page.getByRole('button', { name: 'Scan ports' }).click();
    const row = rowOf(page, port);
    const stop = row.getByRole('button', { name: `Stop Metro on port ${port}` });
    await expect(stop).toBeVisible();
    await stop.click();
    const stopping = page.getByRole('dialog', { name: `Stop the Metro on port ${port}?` });
    await stopping.getByRole('button', { name: 'Stop Metro' }).click();
    // SIGTERM is ignored: after five seconds the row offers Force stop as a labelled red button.
    const force = row.getByRole('button', { name: 'Force stop', exact: true });
    await expect(force).toBeVisible({ timeout: 30000 });
    expect(await buttonShape(force)).toEqual({ height: 32, border: '1px', fits: true });
    await expect(row.getByRole('button', { name: `Stop Metro on port ${port}` })).toHaveCount(0);
    expect(child.exitCode).toBeNull();
    await captureBothThemes(application, page, evidence, 'row-force-stop');
    await force.click();
    const confirm = page.getByRole('dialog', { name: `Force stop the Metro on port ${port}?` });
    await expect(confirm).toContainText('did not stop within 5 seconds');
    await confirm.getByRole('button', { name: 'Force stop', exact: true }).click();
    await expect.poll(() => child.exitCode !== null || child.signalCode !== null).toBe(true);
    await expect(row).toHaveCount(0, { timeout: 20000 });
  } finally {
    child.kill('SIGKILL');
  }
}
