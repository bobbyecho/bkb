import { expect } from '@playwright/test';
export async function navigateTo(page, name) {
  const target = page.getByRole('button', { name, exact: true });
  if (!(await target.isVisible()))
    await page.getByRole('button', { name: 'Debugging tools', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

export async function openSetup(page, ...sections) {
  await navigateTo(page, 'Setup');
  for (const label of sections) {
    const summary = page.locator('.connection-view > details > summary').filter({ hasText: label });
    if (!(await summary.evaluate((element) => element.parentElement.open))) await summary.click();
  }
}

// The App selector appears only when the selected project and device have several live
// runtimes; otherwise the runtime follows automatically. Returns whether it was chosen.
export async function chooseRuntime(page, targetId) {
  const select = page.getByLabel('App / runtime', { exact: true });
  // The header re-renders after a project or device change; wait for either outcome.
  if (targetId !== 'all')
    await expect
      .poll(
        async () =>
          (await select.isVisible()) ||
          (await selectedRuntime(page).getAttribute('data-runtime-id')) === targetId,
      )
      .toBe(true);
  if (await select.isVisible()) {
    await select.selectOption(targetId);
    return true;
  }
  if (targetId !== 'all')
    await expect(selectedRuntime(page)).toHaveAttribute('data-runtime-id', targetId);
  return false;
}

export function selectedRuntime(page) {
  return page.locator('.context-selectors');
}

// The Metro page scans when it opens and that scan's result clears any error shown meanwhile, so
// checks that expect an error wait for the scan first.
export async function metroScanIdle(page) {
  await expect(page.getByRole('status').filter({ hasText: 'Scanning ports' })).toHaveCount(0, {
    timeout: 20000,
  });
}
