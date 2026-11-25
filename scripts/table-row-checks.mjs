import { expect } from '@playwright/test';

// Whole-row selection in a DataTable of SelectableTableRow rows: a click on any plain cell
// selects, only the row draws the marker, the keyboard still goes through the row's button, and
// the row shows a pointer. `table` is the table's Playwright locator (needs two or more rows).
export async function verifyRowSelection(table) {
  const rows = table.locator('tbody tr.ui-table-row--selectable');
  expect(await rows.count()).toBeGreaterThan(1);
  const state = () => rows.evaluateAll((all) => all.map((row) => row.dataset.selected));
  await rows.nth(0).locator('td').nth(1).click();
  await expect.poll(state).toEqual(['true', ...Array((await rows.count()) - 1).fill('false')]);
  const look = await rows.nth(0).evaluate((row) => {
    const button = row.querySelector('.ui-table-action');
    const own = getComputedStyle(row);
    const inner = getComputedStyle(button);
    return {
      cursor: own.cursor,
      rowMarker: own.boxShadow !== 'none',
      buttonMarker: inner.boxShadow !== 'none',
      buttonFill: inner.backgroundColor,
    };
  });
  expect(look).toEqual({
    cursor: 'pointer',
    rowMarker: true,
    buttonMarker: false,
    buttonFill: 'rgba(0, 0, 0, 0)',
  });
  await rows.nth(1).locator('.ui-table-action').focus();
  await table.page().keyboard.press('Enter');
  await expect
    .poll(state)
    .toEqual(['false', 'true', ...Array((await rows.count()) - 2).fill('false')]);
}
