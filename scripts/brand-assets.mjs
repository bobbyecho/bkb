// `node scripts/brand-assets.mjs [--raster] [--check]`
// Writes the brand SVGs in assets/brand from the one mark in scripts/brand/inspector-mark.mjs. `--raster` also
// renders app-icon-1024.png, app-icon.icns, logo-round-512.png and docs/assets/social-preview.png with Chromium (a development
// tool: set BKB_CHROMIUM to a Chromium or headless-shell executable if Playwright's own is not installed).
// `--check` reports an SVG that is out of date instead of writing.
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  appIconSvg,
  lockupDark,
  lockupLight,
  markSvg,
  roundLogoSvg,
  socialSvg,
} from './brand/assets.mjs';

const root = resolve('.');
const FILES = [
  ['assets/brand/mark.svg', markSvg],
  ['assets/brand/logo-dark.svg', lockupDark],
  ['assets/brand/logo-light.svg', lockupLight],
  ['assets/brand/app-icon.svg', appIconSvg],
  ['assets/brand/logo-round.svg', roundLogoSvg],
  ['docs/assets/social-preview.svg', socialSvg],
];
const check = process.argv.includes('--check');
const raster = process.argv.includes('--raster');

let stale = false;
for (const [path, render] of FILES) {
  const next = render();
  const current = await readFile(join(root, path), 'utf8').catch(() => '');
  if (check) {
    stale ||= current !== next;
    console.log(`${current === next ? 'current' : 'out of date'}  ${path}`);
  } else {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), next);
    console.log(`wrote ${path}`);
  }
}
if (check) process.exit(stale ? 1 : 0);

if (raster) {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch(
    process.env.BKB_CHROMIUM ? { executablePath: process.env.BKB_CHROMIUM } : {},
  );
  const render = async (svgPath, width, height, out) => {
    const page = await browser.newPage({ viewport: { width, height } });
    const svg = await readFile(join(root, svgPath), 'utf8');
    await page.setContent(
      `<body style="margin:0;background:transparent"><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${width}" height="${height}" style="display:block"></body>`,
    );
    await page.waitForTimeout(150);
    await page.screenshot({ path: out, omitBackground: true });
    await page.close();
  };
  await render(
    'assets/brand/app-icon.svg',
    1024,
    1024,
    join(root, 'assets/brand/app-icon-1024.png'),
  );
  await render(
    'assets/brand/logo-round.svg',
    512,
    512,
    join(root, 'assets/brand/logo-round-512.png'),
  );
  await render(
    'docs/assets/social-preview.svg',
    1280,
    640,
    join(root, 'docs/assets/social-preview.png'),
  );
  const set = join(await mkdtemp(join(tmpdir(), 'bkb-icon-')), 'AppIcon.iconset');
  await mkdir(set);
  for (const size of [16, 32, 128, 256, 512]) {
    await render('assets/brand/app-icon.svg', size, size, join(set, `icon_${size}x${size}.png`));
    await render(
      'assets/brand/app-icon.svg',
      size * 2,
      size * 2,
      join(set, `icon_${size}x${size}@2x.png`),
    );
  }
  execFileSync('iconutil', [
    '--convert',
    'icns',
    set,
    '--output',
    join(root, 'assets/brand/app-icon.icns'),
  ]);
  await rm(join(set, '..'), { recursive: true, force: true });
  await browser.close();
  console.log(
    'rendered app-icon-1024.png, app-icon.icns, logo-round-512.png and docs/assets/social-preview.png',
  );
}
