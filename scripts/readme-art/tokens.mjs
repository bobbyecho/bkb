// The Graphite colour tokens of DESIGN.md section 3, as the README illustration uses them, and
// the WCAG contrast arithmetic the tests check them with.

/** @typedef {{ canvas: string, surface: string, subtle: string, border: string, strong: string, text: string, secondary: string, muted: string, accent: string, accentText: string, success: string, warning: string, danger: string, info: string, primary: string, primaryText: string, fillText: string, screen: string, screenText: string, bezel: string }} Theme */

/** @type {Record<'light' | 'dark', Theme>} */
export const THEMES = {
  light: {
    canvas: '#F7F7F5',
    surface: '#FBFBFA',
    subtle: '#EFEFEC',
    border: '#E4E4E1',
    strong: '#C9C9C5',
    text: '#171717',
    secondary: '#525252',
    muted: '#6B6B6B',
    accent: '#D3036A',
    accentText: '#FBFBFA',
    success: '#15803D',
    warning: '#C2410C',
    danger: '#C62828',
    info: '#1D4ED8',
    primary: '#171717',
    primaryText: '#F7F7F5',
    fillText: '#FBFBFA',
    // Captured device pixels do not follow the theme.
    screen: '#F4F4F2',
    screenText: '#171717',
    bezel: '#171717',
  },
  dark: {
    canvas: '#0E0E0F',
    surface: '#161618',
    subtle: '#1E1E21',
    border: '#2A2A2D',
    strong: '#3A3A3E',
    text: '#EDEDED',
    secondary: '#A1A1A1',
    muted: '#8A8A8A',
    accent: '#FF6BB0',
    accentText: '#0E0E0F',
    success: '#4ADE80',
    warning: '#FBBF24',
    danger: '#F87171',
    info: '#60A5FA',
    primary: '#EDEDED',
    primaryText: '#0E0E0F',
    fillText: '#FBFBFA',
    screen: '#F4F4F2',
    screenText: '#171717',
    bezel: '#2A2A2D',
  },
};

// Fills that do not change with the theme: Connect and Clear logs keep their own fill and text.
export const FILLS = { success: '#15803D', danger: '#C62828', info: '#1D4ED8', text: '#FBFBFA' };

/**
 * @param {string} hex `#RRGGBB`
 * @returns {[number, number, number]}
 */
const channels = (hex) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));

/** @param {string} hex */
function luminance(hex) {
  const [r, g, b] = channels(hex).map((value) => {
    const unit = value / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/**
 * WCAG contrast ratio of two colours.
 * @param {string} a
 * @param {string} b
 */
export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

/**
 * `foreground` over `background` at `alpha` (a semantic row tint).
 * @param {string} foreground
 * @param {string} background
 * @param {number} alpha
 */
export function blend(foreground, background, alpha) {
  const mixed = channels(foreground).map((value, index) =>
    Math.round(value * alpha + (channels(background)[index] ?? 0) * (1 - alpha)),
  );
  return `#${mixed
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}
