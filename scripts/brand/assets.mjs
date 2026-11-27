import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARK_BOX, MARK_HEIGHT, MARK_PATH, MARK_WIDTH } from './inspector-mark.mjs';

// Every brand SVG, rendered from one mark. Flat files (mark, lockups) are for the interface, which has no
// gradients or glows (DESIGN.md); the app icon and the social card get the white-metal finish.

const here = dirname(fileURLToPath(import.meta.url));
const INK_DARK = '#171717';
const INK_LIGHT = '#F7F7F5';

// The wordmark letters, in the lockup's own units (a 120-high strip), shared with apps/desktop/src/renderer/ui/Logo.tsx.
const LETTERS = [
  'M8 0V120M0 7.5H56A26.25 26.25 0 0 1 56 60H8M8 60H60A26.25 26.25 0 0 1 60 112.5H0',
  'M120 0V120M194 -12L124 70M147 49L200 132',
  'M230 0V120M222 7.5H278A26.25 26.25 0 0 1 278 60H230M230 60H282A26.25 26.25 0 0 1 282 112.5H222',
];
const lettersGroup = (stroke) =>
  `<g transform="translate(152 0)"><g fill="none" stroke="${stroke}" stroke-width="15" stroke-linejoin="miter" clip-path="url(#cap)">${LETTERS.map((d) => `<path d="${d}"/>`).join('')}</g></g>`;

/** The mark scaled to a 120-high lockup. */
export const LOCKUP_SCALE = 120 / MARK_HEIGHT;
const f = (value) => value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');

/** The mark alone, one colour, for the interface. */
export function markSvg() {
  const [x0, y0] = MARK_BOX;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${MARK_WIDTH} ${MARK_HEIGHT}" width="64" height="${Math.round((64 * MARK_HEIGHT) / MARK_WIDTH)}" color="${INK_DARK}">
  <title>BKB</title>
  <path d="${MARK_PATH}" fill="currentColor" fill-rule="evenodd"/>
</svg>
`;
}

/** The mark and the BKB letters, one colour. `ink` is the colour of the artwork. */
export function lockupSvg(ink) {
  const [x0, y0] = MARK_BOX;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 120" width="512" height="120" color="${ink}">
  <title>BKB</title>
  <defs><clipPath id="cap"><rect x="0" y="0" width="320" height="120"/></clipPath></defs>
  <g transform="scale(${f(LOCKUP_SCALE)}) translate(${-x0} ${-y0})"><path d="${MARK_PATH}" fill="currentColor" fill-rule="evenodd"/></g>
  ${lettersGroup('currentColor')}
</svg>
`;
}

export const lockupDark = () => lockupSvg(INK_DARK);
export const lockupLight = () => lockupSvg(INK_LIGHT);

const DEFS = `<defs>
  <linearGradient id="bg" x1="0" y1="100" x2="0" y2="924" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2A2A2E"/><stop offset="0.5" stop-color="#17171A"/><stop offset="1" stop-color="#0E0E0F"/></linearGradient>
  <linearGradient id="rim" x1="0" y1="100" x2="0" y2="520" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.28"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
  <linearGradient id="snow" x1="0" y1="150" x2="0" y2="900" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.5" stop-color="#F6F6F9"/><stop offset="0.85" stop-color="#DCDCE3"/><stop offset="1" stop-color="#C6C6CF"/></linearGradient>
  <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="1"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
  <filter id="drop" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="14"/></filter>
  <filter id="bloom" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="26"/></filter>
</defs>`;

/** The mark in white metal on the 1024 grid (`size` is its width): shadow, soft bloom, a white body lit from above and shaded on the right. */
function metalMark(size) {
  const scale = size / MARK_WIDTH;
  const [x0, y0, x1, y1] = MARK_BOX;
  const place = (body) =>
    `<g transform="translate(512 512) scale(${f(scale)}) translate(${f(-(x0 + x1) / 2)} ${f(-(y0 + y1) / 2)})">${body}</g>`;
  const shape = (fill) => `<path d="${MARK_PATH}" fill="${fill}" fill-rule="evenodd"/>`;
  return `<mask id="mark" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">${place(shape('#fff'))}</mask>
<g transform="translate(0 16)" opacity="0.6" filter="url(#drop)">${place(shape('#000'))}</g>
<g opacity="0.2" filter="url(#bloom)">${place(shape('#FFFFFF'))}</g>
<g mask="url(#mark)"><rect x="0" y="100" width="1024" height="824" fill="url(#snow)"/><rect x="520" y="100" width="504" height="824" fill="#6C6C76" opacity="0.13"/><rect x="0" y="100" width="1024" height="300" fill="url(#gloss)" opacity="0.4"/></g>`;
}

/** The application icon: a graphite squircle that is never pure black, and the mark in white metal. */
export function appIconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <title>BKB</title>
  ${DEFS}
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)"/>
  <rect x="101" y="101" width="822" height="822" rx="184" fill="none" stroke="url(#rim)" stroke-width="2"/>
  ${metalMark(640)}
</svg>
`;
}

/** The round logo (for avatars and the README): the same graphite and white metal, in a circle. */
export function roundLogoSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <title>BKB</title>
  ${DEFS}
  <circle cx="512" cy="512" r="496" fill="url(#bg)"/>
  <circle cx="512" cy="512" r="495" fill="none" stroke="url(#rim)" stroke-width="2"/>
  ${metalMark(570)}
</svg>
`;
}

const fontFace = (family, weight, file) =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(join(here, '../readme-art/fonts', file)).toString('base64')}) format('woff2')}`;

/** The repository's social preview, 1280 by 640: the icon, the wordmark and the line the README opens with. */
export function socialSvg() {
  const icon = appIconSvg()
    .replace(/^<svg[^>]*>\s*<title>BKB<\/title>/, '')
    .replace(/<\/svg>\s*$/, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640" width="1280" height="640">
  <title>BKB</title>
  <style>${fontFace('BKB Sans', 400, 'Geist-400.woff2')}${fontFace('BKB Sans', 600, 'Geist-600.woff2')}.t{font-family:'BKB Sans',ui-sans-serif,system-ui,sans-serif}</style>
  <defs><linearGradient id="card" x1="0" y1="0" x2="0" y2="640" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1B1B1E"/><stop offset="1" stop-color="#0E0E0F"/></linearGradient><clipPath id="cap"><rect x="0" y="0" width="320" height="120"/></clipPath></defs>
  <rect width="1280" height="640" fill="url(#card)"/>
  <svg x="70" y="70" width="500" height="500" viewBox="0 0 1024 1024">${icon}</svg>
  <g transform="translate(640 176) scale(1.3)">${lettersGroup(INK_LIGHT).replace('translate(152 0)', 'translate(0 0)')}</g>
  <text x="640" y="392" class="t" font-size="38" font-weight="600" fill="${INK_LIGHT}">One window for every</text>
  <text x="640" y="442" class="t" font-size="38" font-weight="600" fill="${INK_LIGHT}">React Native app you work on.</text>
</svg>
`;
}
