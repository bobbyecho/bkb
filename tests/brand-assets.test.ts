import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  appIconSvg,
  lockupDark,
  lockupLight,
  markSvg,
  roundLogoSvg,
  socialSvg,
} from '../scripts/brand/assets.mjs';
import { MARK_BOX, MARK_PATH } from '../scripts/brand/inspector-mark.mjs';

const read = (path: string) => readFileSync(path, 'utf8');

describe('the brand assets', () => {
  it.each([
    ['assets/brand/mark.svg', markSvg],
    ['assets/brand/logo-dark.svg', lockupDark],
    ['assets/brand/logo-light.svg', lockupLight],
    ['assets/brand/app-icon.svg', appIconSvg],
    ['assets/brand/logo-round.svg', roundLogoSvg],
    ['docs/assets/social-preview.svg', socialSvg],
  ] as const)('%s is up to date (run `node scripts/brand-assets.mjs`)', (path, render) => {
    expect(read(path)).toBe(render());
  });

  it('keeps the interface artwork flat: one colour, no gradient, no filter', () => {
    for (const path of [
      'assets/brand/mark.svg',
      'assets/brand/logo-dark.svg',
      'assets/brand/logo-light.svg',
    ])
      expect(read(path), path).not.toMatch(/gradient|filter|opacity|<image|<script/i);
  });

  it('draws the mark as one even-odd path with its two eyes cut and set in', () => {
    expect(MARK_PATH.match(/M/g)?.length).toBe(3);
    expect(MARK_PATH).toMatch(/^M[\d. ]+L/);
    expect(read('assets/brand/mark.svg')).toContain('fill-rule="evenodd"');
    expect(MARK_BOX[2]).toBeGreaterThan(MARK_BOX[0] ?? 0);
  });

  it('is mirrored by the interface logo component', () => {
    const logo = read('apps/desktop/src/renderer/ui/Logo.tsx');
    expect(logo).toContain(MARK_PATH);
    const lockup = read('assets/brand/logo-dark.svg');
    const transform = /scale\(([\d.]+)\) translate\(([-\d.]+) ([-\d.]+)\)/.exec(lockup);
    expect(transform).not.toBeNull();
    expect(logo).toContain(
      `scale(${transform?.[1]}) translate(${transform?.[2]} ${transform?.[3]})`,
    );
  });

  it('gives the app icon a graphite square that is never pure black', () => {
    const icon = read('assets/brand/app-icon.svg');
    expect(icon).not.toContain('#000000"');
    expect(icon).toContain('#0E0E0F');
  });

  it('ships the raster files the build and the DMG need', () => {
    for (const file of [
      'assets/brand/app-icon-1024.png',
      'assets/brand/app-icon.icns',
      'docs/assets/social-preview.png',
    ])
      expect(read(file).length, file).toBeGreaterThan(1000);
  });
});
