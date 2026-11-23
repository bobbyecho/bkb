import { expect } from '@playwright/test';

// Computed colors are `rgb(0-255 ...)`, or `color(srgb 0-1 ...)` for color-mix backgrounds.
function luminance(color) {
  const scale = color.startsWith('color(') ? 1 : 255;
  const channels = color
    .replace(/^color\(srgb/, '')
    .match(/[\d.]+/g)
    .slice(0, 3)
    .map(Number)
    .map((value) => {
      const channel = value / scale;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

export async function verifyRenderedContrast(page, selector = '.ui-control, .ui-row, .ui-badge') {
  const samples = await page.locator(selector).evaluateAll((elements) =>
    elements
      .filter((element) => element.getBoundingClientRect().height > 0)
      .map((element) => {
        let ancestor = element;
        let background;
        do {
          background = getComputedStyle(ancestor).backgroundColor;
          ancestor = ancestor.parentElement;
        } while (background === 'rgba(0, 0, 0, 0)' && ancestor);
        return {
          label: element.getAttribute('aria-label') ?? element.textContent?.trim(),
          foreground: getComputedStyle(element).color,
          background,
        };
      }),
  );
  for (const sample of samples) {
    const light = luminance(sample.foreground);
    const dark = luminance(sample.background);
    sample.contrast = (Math.max(light, dark) + 0.05) / (Math.min(light, dark) + 0.05);
    expect(sample.contrast, sample.label).toBeGreaterThanOrEqual(4.5);
  }
  return samples;
}

export async function verifyControlStates(page) {
  await page.getByLabel('Preferred editor', { exact: true }).selectOption('custom');
  await page.getByLabel('Editor executable', { exact: true }).fill('/tmp/bkb-layout-editor');
  const save = page.getByRole('button', { name: 'Save source navigation', exact: true });
  await expect(save).toBeEnabled();
  await save.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(save).toBeFocused();
  const focus = await save.evaluate((element) => {
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: style.outlineWidth, offset: style.outlineOffset };
  });
  expect(focus).toEqual({ style: 'solid', width: '2px', offset: '2px' });
  const enabled = await save.boundingBox();
  await page.getByLabel('Editor arguments', { exact: true }).fill('invalid json');
  await expect(save).toBeDisabled();
  const disabled = await save.boundingBox();
  expect(disabled.width).toBe(enabled.width);
  expect(disabled.height).toBe(enabled.height);
  return { enabled, disabled, focus };
}
