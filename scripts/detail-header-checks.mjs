import { expect } from '@playwright/test';
import { join } from 'node:path';
import { captureWindow } from './theme-desktop-checks.mjs';

// The detail header every list/detail tool shares (DetailPanel): the identity on the left in mono
// semibold, the actions, then the close control last; the facts right under the bar in two aligned
// columns; no " · " between facts. `detail` is the Playwright locator of the detail pane.
export async function verifyDetailHeader(detail, { identity, facts, jump }) {
  const bar = detail.locator('.detail-bar');
  await expect(bar.locator('.detail-bar__identity')).toContainText(identity);
  const look = await bar.locator('.detail-bar__identity').evaluate((element) => {
    const style = getComputedStyle(element);
    const buttons = [...element.closest('.detail-bar').querySelectorAll('button')];
    return {
      family: style.fontFamily,
      weight: Number(style.fontWeight),
      closeIsLast: buttons[buttons.length - 1]?.getAttribute('aria-label') === 'Close details',
    };
  });
  expect(look.family).toContain('Geist Mono');
  expect(look.weight).toBeGreaterThanOrEqual(600);
  expect(look.closeIsLast).toBe(true);
  const jumps = bar.getByRole('button', { name: 'Jump to code', exact: true });
  await expect(jumps).toHaveCount(jump ? 1 : 0);
  const labels = await detail.locator('.ui-detail-facts dt').allTextContents();
  expect(labels).toEqual(expect.arrayContaining(facts));
  const layout = await detail.locator('.ui-detail-facts').evaluate((list) => {
    const lefts = new Set(
      [...list.querySelectorAll('dd')].map((value) =>
        Math.round(value.getBoundingClientRect().left),
      ),
    );
    const next = list.previousElementSibling;
    return { valueColumns: lefts.size, afterBar: next?.classList.contains('detail-bar') };
  });
  expect(layout).toEqual({ valueColumns: 1, afterBar: true });
  const text = await detail.locator('.detail-bar, .ui-detail-facts').allTextContents();
  expect(text.join('\n'), 'no " · " separators in the header or facts').not.toContain(' · ');
}

// Both themes of the same detail, by switching the document theme.
export async function captureDetailThemes(application, page, directory, name) {
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await captureWindow(application, page, join(directory, `detail-${name}-${theme}.png`));
  }
}

// A narrow window swaps the list for the detail, and the close control becomes Back.
export async function verifyNarrowBack(application, page, { pane, directory, name }) {
  await application.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setSize(560, 900);
  });
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(560);
  const back = page.getByRole('button', { name: `Back to ${pane}`, exact: true });
  await expect(back).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close details', exact: true })).toHaveCount(0);
  await captureWindow(application, page, join(directory, `detail-${name}-narrow.png`));
  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll('.ui-inspection-detail .ui-table-scroll')].some(
      (scroller) => scroller.scrollWidth > scroller.clientWidth,
    ),
  );
  expect(overflow, 'a detail table scrolls sideways in a narrow pane').toBe(false);
  await back.click();
  await expect(back).toHaveCount(0);
  await application.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setSize(1440, 900);
  });
}
