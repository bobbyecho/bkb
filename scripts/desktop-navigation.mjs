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
