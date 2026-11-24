import { navigateTo } from './desktop-navigation.mjs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect } from '@playwright/test';
import { join } from 'node:path';

async function startEmptyMetro(available) {
  const server = createServer((_request, response) => {
    response.statusCode = available ? 200 : 503;
    response.setHeader('content-type', 'application/json');
    response.end('[]');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing Metro smoke address.');
  return {
    endpoint: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

const portOf = (endpoint) => new URL(endpoint).port;

// Attach Metro on the Metro page saves the endpoint even when that Metro is offline.
async function attach(page, endpoint) {
  await page.getByRole('button', { name: 'Attach Metro', exact: true }).first().click();
  await page.getByLabel(/Metro endpoint/).fill(endpoint);
  await page.getByRole('button', { name: 'Attach', exact: true }).click();
  await expect(
    page.getByRole('button', { name: `Reconnect, port ${portOf(endpoint)}`, exact: true }),
  ).toBeVisible();
}

export async function checkSavedMetros(page, evidence) {
  const first = await startEmptyMetro(false);
  let second;
  try {
    second = await startEmptyMetro(true);
    await navigateTo(page, 'Metro');
    await attach(page, first.endpoint);
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
    await attach(page, second.endpoint);
    await navigateTo(page, 'Console');
    // There is no Metro selector: logs are never filtered by Metro.
    await expect(page.getByLabel('Metro', { exact: true })).toHaveCount(0);
    // Console opens at the newest row; search for the older SQL event.
    await page.getByRole('searchbox', { name: 'Search logs' }).fill('SELECT products');
    await expect(page.getByText('SELECT products', { exact: true })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search logs' }).fill('');
    await navigateTo(page, 'Metro');
    await page
      .getByRole('button', { name: `Forget, port ${portOf(first.endpoint)}`, exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: `Reconnect, port ${portOf(first.endpoint)}`, exact: true }),
    ).toHaveCount(0);
    await expect(page.getByLabel('Metro', { exact: true })).toHaveCount(0);
    await navigateTo(page, 'Console');
    await page.getByRole('searchbox', { name: 'Search logs' }).fill('SELECT products');
    await expect(page.getByText('SELECT products', { exact: true })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search logs' }).fill('');
    await navigateTo(page, 'Metro');
    await page
      .getByRole('button', { name: `Reconnect, port ${portOf(second.endpoint)}`, exact: true })
      .click();
    await page.screenshot({ path: join(evidence, 'multi-metro-connections.png') });
    await page.reload();
    await expect(page.getByLabel('Metro', { exact: true })).toHaveCount(0);
    await navigateTo(page, 'Metro');
    await expect(
      page.getByRole('button', { name: `Reconnect, port ${portOf(second.endpoint)}`, exact: true }),
    ).toBeVisible();
    await navigateTo(page, 'Console');
  } finally {
    await first.close();
    await second?.close();
  }
}
