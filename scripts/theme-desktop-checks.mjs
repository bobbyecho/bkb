import { expect } from '@playwright/test';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { navigateTo } from './desktop-navigation.mjs';
import { verifyControlStates, verifyRenderedContrast } from './theme-control-checks.mjs';

async function measureControls(page) {
  return page.locator('.ui-control').evaluateAll((elements) =>
    elements
      .filter((element) => element.getBoundingClientRect().height > 0)
      .map((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          label: element.getAttribute('aria-label') ?? element.textContent?.trim(),
          height: rect.height,
          line: style.lineHeight === 'normal' ? null : parseFloat(style.lineHeight),
          inlineInset: parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth),
          blockInset: parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth),
          icon:
            element.classList.contains('ui-icon-button') ||
            element.classList.contains('ui-toolbar__button--icon'),
          compact: element.classList.contains('ui-control--compact'),
          insideViewport: rect.left >= 0 && rect.right <= window.innerWidth + 1,
        };
      }),
  );
}

async function verifyGeometry(page) {
  await verifySelectGeometry(page);
  const controls = await measureControls(page);
  expect(controls.length).toBeGreaterThan(4);
  for (const control of controls) {
    expect(control.insideViewport, control.label).toBe(true);
    expect(control.height, control.label).toBeGreaterThanOrEqual(control.compact ? 32 : 36);
    expect(control.blockInset, control.label).toBe(control.compact ? 6 : 8);
    if (control.line !== null) {
      expect(control.blockInset * 2 + control.line, control.label).toBe(control.compact ? 32 : 36);
    } else {
      expect(control.height, control.label).toBe(control.compact ? 32 : 36);
    }
    if (!control.icon) expect(control.inlineInset, control.label).toBe(12);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  );
  const fields = await page.locator('.ui-field').evaluateAll((elements) =>
    elements
      .filter((element) => element.getBoundingClientRect().height > 0)
      .map((element) => {
        const input = element.querySelector('.ui-control');
        if (!input) return 0;
        const field = element.getBoundingClientRect();
        const control = input.getBoundingClientRect();
        // Inline fields place the label before the control; it must stay inside the field.
        if (element.classList.contains('ui-field--inline'))
          return control.left > field.left && control.right <= field.right + 1 ? 0 : -1;
        return Math.round(control.left - field.left);
      }),
  );
  expect(fields.every((offset) => offset === 0)).toBe(true);
  return controls;
}
export async function verifySelectGeometry(page) {
  const arrows = await page.locator('.ui-select-shell--menu').evaluateAll((elements) =>
    elements
      .filter((element) => element.getBoundingClientRect().height > 0)
      .map((element) => {
        const select = element.querySelector('select');
        const icon = element.querySelector('svg');
        const control = select.getBoundingClientRect();
        const chevron = icon.getBoundingClientRect();
        return {
          inset: control.right - chevron.right,
          centered: Math.abs(control.y + control.height / 2 - chevron.y - chevron.height / 2),
          reserved:
            parseFloat(getComputedStyle(select).paddingRight) +
            parseFloat(getComputedStyle(select).borderRightWidth),
          width: chevron.width,
        };
      }),
  );
  for (const arrow of arrows) {
    expect(arrow.inset).toBe(12);
    expect(arrow.width).toBe(16);
    expect(arrow.centered).toBeLessThanOrEqual(1);
    expect(arrow.reserved).toBeGreaterThanOrEqual(36);
  }
}

async function verifyFonts(page) {
  const fonts = await page.evaluate(async () => {
    const required = ['14px "Geist"', '14px "Geist Mono"'];
    const loaded = await Promise.all(required.map((font) => document.fonts.load(font, 'BKB Ą')));
    return loaded.map((faces) =>
      faces.map((face) => ({ family: face.family, status: face.status })),
    );
  });
  expect(
    fonts.every((faces) => faces.length > 0 && faces.every((face) => face.status === 'loaded')),
  ).toBe(true);
  return fonts;
}

async function verifySystemTheme(page) {
  await navigateTo(page, 'Preferences');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByLabel('Theme', { exact: true }).selectOption('system');
  await navigateTo(page, 'Console');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(
    await page
      .locator('.ui-control')
      .first()
      .evaluate((element) => getComputedStyle(element).transitionDuration),
  ).toBe('0s');
  await navigateTo(page, 'Preferences');
  await page.getByLabel('Theme', { exact: true }).selectOption('light');
}

async function verifyVirtualRows(page, logger) {
  for (let index = 0; index < 120; index++) {
    logger
      .channel('layout')
      .log(
        `Layout ${index}: ${index % 2 ? 'short' : 'long wrapped diagnostic content '.repeat(18)}`,
      );
  }
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.bkb
          .snapshot()
          .then((snapshot) => snapshot.events.filter((event) => event.channel === 'layout').length),
      ),
    )
    .toBe(120);
  const stream = page.getByLabel('Captured events', { exact: true });
  await expect
    .poll(async () => {
      await stream.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      return page.getByRole('button', { name: /Layout 119: short/ }).isVisible();
    })
    .toBe(true);
  await expect(page.getByRole('button', { name: /Layout 119: short/ })).toBeVisible();
  expect(await page.locator('.event-row').count()).toBeLessThan(40);
  const rows = await page.locator('.event-row').evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        top: rect.top,
        bottom: rect.bottom,
        height: rect.height,
        scroll: element.scrollHeight,
        client: element.clientHeight,
      };
    }),
  );
  // Log rows are single-line terminal rows; the selected row expands in place.
  expect(rows.every((row) => row.height <= 36)).toBe(true);
  rows.forEach((row, index) => {
    expect(row.scroll).toBeLessThanOrEqual(row.client + 1);
    if (index) expect(row.top).toBeGreaterThanOrEqual(rows[index - 1].bottom - 1);
  });
  await page.getByRole('button', { name: /Layout 118: long/ }).click();
  // Wide panes show the detail beside the list, narrow ones open it inside the list.
  await expect(page.getByLabel('Selected event', { exact: true })).toContainText(
    'Layout 118: long wrapped diagnostic content',
  );
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  return rows;
}

async function resize(application, page, width, height, zoom = 1) {
  await application.evaluate(
    ({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.setSize(size.width, size.height);
      window.webContents.setZoomFactor(size.zoom);
    },
    { width, height, zoom },
  );
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width / zoom);
}

export async function captureWindow(application, page, path) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
      }),
  );
  const png = await application.evaluate(async ({ BrowserWindow }) => {
    const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage();
    return image.toPNG().toString('base64');
  });
  await writeFile(path, Buffer.from(png, 'base64'));
}

export async function checkThemeLayout(application, page, logger, evidence) {
  const fonts = await verifyFonts(page);
  await verifySystemTheme(page);
  const states = await verifyControlStates(page);
  await verifyGeometry(page);
  const contrast = [];
  for (const theme of ['light', 'dark']) {
    await page.getByLabel('Theme', { exact: true }).selectOption(theme);
    contrast.push({ theme, samples: await verifyRenderedContrast(page) });
  }
  await page.getByLabel('Theme', { exact: true }).selectOption('light');
  const geometry = [];
  for (const width of [1440, 1280, 960]) {
    await resize(application, page, width, 1000);
    for (const view of ['Setup', 'Preferences', 'Console']) {
      await navigateTo(page, view);
      geometry.push({ width, view, controls: await verifyGeometry(page) });
    }
  }
  const trigger = page.getByRole('button', { name: 'Debugging tools', exact: true });
  await trigger.click();
  await expect(page.getByRole('button', { name: 'Preferences', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  const rows = await verifyVirtualRows(page, logger);
  await page.screenshot({ path: join(evidence, 'theme-wrapped-logs.png') });
  await resize(application, page, 1440, 1000, 2);
  await navigateTo(page, 'Preferences');
  geometry.push({ zoom: 2, controls: await verifyGeometry(page) });
  await page.getByRole('button', { name: 'Save source navigation' }).scrollIntoViewIfNeeded();
  const zoomViewport = await page.locator('.preferences-view').boundingBox();
  const saveButton = await page
    .getByRole('button', { name: 'Save source navigation' })
    .boundingBox();
  expect(saveButton.y).toBeGreaterThanOrEqual(zoomViewport.y);
  expect(saveButton.y + saveButton.height).toBeLessThanOrEqual(
    zoomViewport.y + zoomViewport.height + 1,
  );
  await captureWindow(application, page, join(evidence, 'theme-200-percent.png'));
  await resize(application, page, 1440, 900);
  await navigateTo(page, 'Console');
  await page.getByLabel('Captured events', { exact: true }).evaluate((element) => {
    element.scrollTop = 0;
  });
  await expect(page.getByText('SELECT products', { exact: true })).toBeVisible();
  await writeFile(
    join(evidence, 'theme-layout.json'),
    JSON.stringify(
      {
        fonts,
        geometry,
        rows,
        states,
        contrast,
        systemTheme: true,
        reducedMotion: true,
        menuEscape: true,
      },
      null,
      2,
    ),
  );
}
