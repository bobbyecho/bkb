export async function navigateTo(page, name) {
  const target = page.getByRole('button', { name, exact: true });
  if (!(await target.isVisible()))
    await page.getByRole('button', { name: 'Debugging tools', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}
