import { expect } from '@playwright/test';
import { join } from 'node:path';
import { navigateTo } from './desktop-navigation.mjs';
import { captureWindow } from './theme-desktop-checks.mjs';

// Every tool's toolbar sits in the same place: same inset from the pane edge, same distance
// from the header, same layout under the narrow-pane container queries.
const WIDTHS = [1440, 800, 480];

function measureToolbar() {
  const view = document.querySelector('.ui-tool-view');
  const toolbar = view?.querySelector('.ui-toolbar');
  if (!view || !toolbar) return undefined;
  const viewBox = view.getBoundingClientRect();
  const style = getComputedStyle(toolbar);
  const search = toolbar.querySelector('input[type="search"], input');
  return {
    paddingLeft: style.paddingLeft,
    paddingRight: style.paddingRight,
    paddingTop: style.paddingTop,
    top: Math.round(toolbar.getBoundingClientRect().top - viewBox.top),
    searchLeft: search ? Math.round(search.getBoundingClientRect().left - viewBox.left) : -1,
    areas: style.gridTemplateAreas,
  };
}

export async function verifyToolbarInset(application, page, tools, evidence) {
  for (const width of WIDTHS) {
    await application.evaluate(({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0].setSize(size, 900);
    }, width);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(width);
    const measured = [];
    for (const name of tools) {
      await navigateTo(page, name);
      await page.locator('.ui-tool-view .ui-toolbar').first().waitFor();
      measured.push({ name, ...(await page.evaluate(measureToolbar)) });
      await captureWindow(application, page, join(evidence, `toolbar-${name}-${width}.png`));
    }
    const [reference, ...others] = measured;
    expect(parseFloat(reference.paddingLeft), `inset of ${reference.name}`).toBeGreaterThan(0);
    for (const other of others) {
      expect(
        { ...other, name: reference.name },
        `${other.name} toolbar against ${reference.name} at ${width}px`,
      ).toEqual(reference);
    }
  }
  await application.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setSize(1440, 900);
  });
}
