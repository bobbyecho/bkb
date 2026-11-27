import { expect } from '@playwright/test';
import { join } from 'node:path';
import { navigateTo, openSetup } from './desktop-navigation.mjs';
import { captureDetailThemes, verifyDetailHeader } from './detail-header-checks.mjs';

async function resize(application, width) {
  await application.evaluate(
    ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 900),
    width,
  );
}

async function checkDivider(page) {
  const divider = page.getByRole('separator', { name: 'Console pane width' });
  await expect(divider).toBeVisible();
  await divider.focus();
  await divider.press('Home');
  await expect(divider).toHaveAttribute('aria-valuenow', '35');
  await divider.press('ArrowRight');
  await expect(divider).toHaveAttribute('aria-valuenow', '37');
  await divider.press('End');
  await expect(divider).toHaveAttribute('aria-valuenow', '65');
  const bounds = await divider.boundingBox();
  const pane = await page.locator('.ui-inspection').boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 30);
  await page.mouse.down();
  await page.mouse.move(pane.x + pane.width / 2, bounds.y + 30);
  await page.mouse.up();
  await expect(divider).toHaveAttribute('aria-valuenow', '50');
}

export async function checkInspectionPane(application, page, logger, evidence) {
  await resize(application, 1440);
  for (let index = 0; index < 80; index++) {
    logger.channel('inspection').log(`Inspection event ${index}`, { index });
  }
  await page.getByRole('searchbox', { name: 'Search logs' }).fill('Inspection event');
  const stream = page.getByLabel('Captured events', { exact: true });
  await expect
    .poll(async () => {
      await stream.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      return page.getByRole('button', { name: /Inspection event 79$/ }).isVisible();
    })
    .toBe(true);
  const row = page.getByRole('button', { name: /Inspection event 79$/ });
  await row.click();
  await checkDivider(page);
  const offset = await stream.evaluate((element) => element.scrollTop);
  await navigateTo(page, 'Setup');
  await navigateTo(page, 'Console');
  await expect(page.getByRole('searchbox', { name: 'Search logs' })).toHaveValue(
    'Inspection event',
  );
  const detail = page.getByRole('region', { name: 'Console details', exact: true });
  await expect(detail).toBeVisible();
  // The shared header; a log's facts stay in the footer.
  await verifyDetailHeader(detail, {
    facts: ['Channel', 'Source'],
    factsAt: 'footer',
    jump: true,
    buttons: ['Copy logs'],
  });
  await captureDetailThemes(application, page, evidence, 'console');
  await expect(page.getByRole('separator')).toHaveAttribute('aria-valuenow', '50');
  await expect.poll(() => stream.evaluate((element) => element.scrollTop)).toBe(offset);
  // In a narrow pane the detail opens inside the list (an accordion), with no separate view.
  await resize(application, 960);
  const inline = page.locator('.event-inline');
  await expect(page.getByRole('region', { name: 'Console list', exact: true })).toBeVisible();
  await expect(inline).toBeVisible();
  await expect(page.getByRole('button', { name: /^Back to/ })).toHaveCount(0);
  await page.screenshot({ path: join(evidence, 'inspection-narrow-details.png') });
  await inline.getByRole('button', { name: 'Close details', exact: true }).click();
  await expect(inline).toHaveCount(0);
  await expect(row).toBeFocused();
  await row.press('Enter');
  await expect(inline).toBeVisible();
  await resize(application, 1440);
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await expect(row).toBeFocused();
  await page.getByRole('searchbox', { name: 'Search logs' }).fill('');
  await expect
    .poll(async () => {
      await stream.evaluate((element) => {
        element.scrollTop = 0;
      });
      return page.getByText('SELECT products', { exact: true }).isVisible();
    })
    .toBe(true);
}

export async function checkGuidedSetup(application, page) {
  await openSetup(page, 'Connected apps', 'Tool coverage', 'Integration examples');
  await expect(page.getByRole('region', { name: 'Connection setup guide' })).toContainText(
    'Expo Go is unsupported',
  );
  const connections = page.getByRole('region', { name: 'Workspace runtime connections' });
  await expect(connections).toContainText('Authenticated SDK connection');
  await expect(connections).toContainText('Device/process binding: unbound');
  await expect(connections).toContainText('Metro binding: unbound');
  const coverage = page.getByRole('region', { name: 'Available tool coverage' });
  await expect(coverage).toContainText('Authenticated custom SDK events.');
  await expect(coverage).not.toContainText('Collector integration is pending');
  await expect(coverage).toContainText('No current usable Images provider.');
  const copyExample = async (label) => {
    await page.getByLabel(label, { exact: true }).getByRole('button', { name: 'Copy' }).click();
    return application.evaluate(({ clipboard }) => clipboard.readText());
  };
  for (const label of ['Setup', 'Logging example']) {
    await page.locator('summary').filter({ hasText: label }).click();
    const copied = await copyExample(label);
    expect(copied).toContain(label === 'Setup' ? "import '@bkbdev/core/register'" : 'getLogger()');
    expect(copied).not.toContain('bkb.config.json');
    await page.locator('summary').filter({ hasText: label }).click();
  }
  // The Storage and Images examples need no configuration of their own: the app's register import
  // supplies it.
  for (const [label, call] of [
    ['Storage example', 'createStorageDiagnostics('],
    ['RN Images example', 'createImageDiagnostics('],
  ]) {
    await page.locator('summary').filter({ hasText: label }).click();
    const copied = await copyExample(label);
    expect(copied).toContain(call);
    expect(copied).not.toContain('bkb.config.json');
    await page.locator('summary').filter({ hasText: label }).click();
  }
}
