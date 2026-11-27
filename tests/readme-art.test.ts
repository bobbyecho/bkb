import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderHero } from '../scripts/readme-art/hero.mjs';
import { FILLS, THEMES, blend, contrast } from '../scripts/readme-art/tokens.mjs';

const themes = ['light', 'dark'] as const;

describe('the README hero', () => {
  it.each(themes)('has an up-to-date %s file (run `node scripts/readme-art.mjs`)', (theme) => {
    expect(readFileSync(`docs/assets/hero-${theme}.svg`, 'utf8')).toBe(renderHero(theme));
  });

  it.each(themes)('%s loads nothing, runs no script and stays light', (theme) => {
    const svg = renderHero(theme);
    expect(svg).not.toMatch(/<script|<foreignObject|<image|<use\b|onload=|javascript:/i);
    expect(svg.replace(/url\(data:[^)]*\)/g, '')).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    expect(svg.length).toBeLessThan(100 * 1024);
  });

  it.each(themes)('%s is an image with a title and a description', (theme) => {
    const svg = renderHero(theme);
    expect(svg).toContain('role="img"');
    expect(svg).toMatch(/<title id="title">[^<]+<\/title>/);
    expect(svg).toMatch(/<desc id="desc">[^<]+<\/desc>/);
  });

  it.each(themes)('%s keeps every text at 14px or more', (theme) => {
    const svg = renderHero(theme);
    const sizes = [...svg.matchAll(/font-size[:=]"?(\d+(?:\.\d+)?)/g)].map((match) =>
      Number(match[1]),
    );
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
  });

  it.each(themes)('%s plays once, in under five seconds, and rests on its last frame', (theme) => {
    const svg = renderHero(theme);
    const animations = [...svg.matchAll(/animation:(\w+) ([\d.]+)s ([\d.]+)s backwards/g)];
    expect(animations.length).toBeGreaterThan(10);
    const end = Math.max(...animations.map((m) => Number(m[2]) + Number(m[3])));
    expect(end).toBeLessThanOrEqual(5);
    expect(svg).not.toMatch(/infinite|animation-iteration-count/);
    expect(svg).toContain('@media (prefers-reduced-motion:reduce){*{animation:none!important}}');
  });

  it.each(themes)(
    '%s shows two apps, each with its Console, its Network and its device',
    (theme) => {
      const svg = renderHero(theme);
      for (const text of [
        'orders-app',
        'driver-app',
        'Pixel 9 Pro',
        'iPhone 16',
        'Network',
        'Console',
        'Method',
        'POST',
      ])
        expect(svg, text).toContain(`>${text}`);
      expect(svg.match(/class="m"/g)?.length).toBeGreaterThan(60);
    },
  );

  it('has the same story in both themes', () => {
    const shape = (svg: string) => svg.replace(/#[0-9A-Fa-f]{6}/g, '#');
    expect(shape(renderHero('light'))).toBe(shape(renderHero('dark')));
  });
});

describe('the hero colours', () => {
  const ratio = 4.5;

  it.each(themes)('%s: text is readable on every surface it sits on', (theme) => {
    const t = THEMES[theme];
    const tintOf = (color: string) => blend(color, t.surface, 0.07);
    const pairs: Array<[string, string, string]> = [
      ['text on canvas', t.text, t.canvas],
      ['text on surface', t.text, t.surface],
      ['text on subtle', t.text, t.subtle],
      ['secondary on canvas', t.secondary, t.canvas],
      ['secondary on surface', t.secondary, t.surface],
      ['secondary on subtle', t.secondary, t.subtle],
      ['muted on surface', t.muted, t.surface],
      ['danger on surface', t.danger, t.surface],
      ['danger on its tint', t.danger, tintOf(t.danger)],
      ['danger on subtle', t.danger, t.subtle],
      ['warning on its tint', t.warning, tintOf(t.warning)],
      ['warning on surface', t.warning, t.surface],
      ['GET on surface', t.success, t.surface],
      ['POST on surface', t.warning, t.surface],
      ['primary label', t.primaryText, t.primary],
      ['inspect label', t.accentText, t.accent],
      ['device text', t.screenText, t.screen],
      ['device secondary text', '#525252', '#FFFFFF'],
      ['device secondary on screen', '#525252', t.screen],
      ['Connect', FILLS.text, FILLS.success],
      ['Clear logs', FILLS.text, FILLS.danger],
      ['Reload', FILLS.text, FILLS.info],
    ];
    for (const [name, foreground, background] of pairs)
      expect(contrast(foreground, background), `${theme}: ${name}`).toBeGreaterThanOrEqual(ratio);
  });

  it('computes contrast the WCAG way', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
    expect(contrast('#777777', '#777777')).toBe(1);
    expect(blend('#FF0000', '#000000', 0.5)).toBe('#800000');
  });
});
