import { expect } from '@playwright/test';
import { join } from 'node:path';
import { verifyRowSelection } from './table-row-checks.mjs';
import { captureWindow } from './theme-desktop-checks.mjs';

// The detail header every list/detail tool shares (DetailPanel): the identity on the left in mono
// semibold, the actions, then the close control last; the facts right under the bar in two aligned
// columns; no " · " between facts. `detail` is the Playwright locator of the detail pane.
// `identity` is the text to expect (any non-empty text when omitted), `facts` the labels to find
// (none to skip: AsyncStorage has no facts), `factsAt: 'footer'` for Console.
export async function verifyDetailHeader(
  detail,
  { identity, facts = [], jump, factsAt = 'top', buttons = [] },
) {
  const bar = detail.locator('.detail-bar');
  if (identity) await expect(bar.locator('.detail-bar__identity')).toContainText(identity);
  else await expect(bar.locator('.detail-bar__identity')).not.toHaveText('');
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
  for (const name of buttons) await expect(bar.getByRole('button', { name })).toBeVisible();
  if (facts.length) await verifyFacts(detail, facts, factsAt);
  // Console's Device fact keeps its compact form with a separator, by the owner's decision.
  const parts = factsAt === 'footer' ? '.detail-bar' : '.detail-bar, .ui-detail-facts';
  const text = await detail.locator(parts).allTextContents();
  expect(text.join('\n'), 'no " · " separators in the header or facts').not.toContain(' · ');
}

async function verifyFacts(detail, facts, factsAt) {
  const labels = await detail.locator('.ui-detail-facts dt').allTextContents();
  expect(labels).toEqual(expect.arrayContaining(facts));
  const layout = await detail.locator('.ui-detail-facts').evaluate((list) => {
    const lefts = new Set(
      [...list.querySelectorAll('dd')].map((value) =>
        Math.round(value.getBoundingClientRect().left),
      ),
    );
    return {
      valueColumns: lefts.size,
      afterBar: !!list.previousElementSibling?.classList.contains('detail-bar'),
      last: !list.nextElementSibling,
    };
  });
  expect(layout.valueColumns).toBe(1);
  if (factsAt === 'top') expect(layout.afterBar).toBe(true);
  else expect(layout.last).toBe(true);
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

// One list/detail tool end to end: a click anywhere on a row selects it with one marker, the
// shared header, both themes, and Back in a narrow window (`pane` is the tool's pane label; omit it
// where the detail opens inside the list instead of replacing it).
export async function verifyListDetail(
  application,
  page,
  { table, detail, header, directory, name, pane },
) {
  await verifyRowSelection(table);
  await verifyDetailHeader(detail, header);
  await captureDetailThemes(application, page, directory, name);
  if (pane) await verifyNarrowBack(application, page, { pane, directory, name });
}
