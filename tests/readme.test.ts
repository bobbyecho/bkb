import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { artifactNames } from '../scripts/release/mac-package.mjs';

const readme = readFileSync('README.md', 'utf8');
const REPOSITORY = 'https://github.com/bobbyecho/bkb';

/** GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens. */
const slug = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s/g, '-');

const withoutCode = readme.replace(/```[\s\S]*?```/g, '');
const headings = [...withoutCode.matchAll(/^#{1,6} (.+)$/gm)].map((match) => slug(match[1] ?? ''));
const markdownLinks = [...withoutCode.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1] ?? '');
const htmlLinks = [...readme.matchAll(/(?:href|src|srcset)="([^"]+)"/g)].map(
  (match) => match[1] ?? '',
);

describe('the README', () => {
  it('has no em dash', () => {
    expect(readme).not.toContain('—');
  });

  it('links to files that exist', () => {
    const local = [...markdownLinks, ...htmlLinks].filter(
      (link) => !/^(https?:|#|mailto:)/.test(link),
    );
    expect(local.length).toBeGreaterThan(5);
    for (const link of local) {
      const path = link.split('#')[0] ?? '';
      expect(existsSync(join(dirname('README.md'), path)), link).toBe(true);
    }
  });

  it('links to headings that exist', () => {
    const anchors = [...markdownLinks, ...htmlLinks].filter((link) => link.startsWith('#'));
    expect(anchors.length).toBeGreaterThanOrEqual(7);
    for (const anchor of anchors) expect(headings, anchor).toContain(anchor.slice(1));
  });

  it('downloads the DMGs the release script builds, from the latest release', () => {
    for (const name of artifactNames())
      expect(readme).toContain(`${REPOSITORY}/releases/latest/download/${name}`);
    expect(readme).toContain(`${REPOSITORY}/releases/latest"`);
  });

  it('gives every image a description, and the hero its size', () => {
    const images = [...readme.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
    expect(images.length).toBe(4);
    for (const image of images) expect(image).toMatch(/alt="[^"]{8,}"/);
    const hero = images.find((image) => image.includes('hero-light.svg')) ?? '';
    expect(hero).toContain('width="880"');
    expect(hero).toContain('height="540"');
    expect(readme).toContain('srcset="docs/assets/hero-dark.svg"');
  });

  it('opens and closes every details block, each with a summary', () => {
    expect(readme.match(/<details>/g)?.length).toBe(readme.match(/<\/details>/g)?.length);
    expect(readme.match(/<details>/g)?.length).toBe(readme.match(/<summary>/g)?.length);
  });

  it('names the published packages and the command the CLI documents', () => {
    expect(readme).toContain('npx @bkbdev/cli init');
    for (const name of [
      '@bkbdev/core',
      '@bkbdev/plugin-renders',
      '@bkbdev/plugin-zustand',
      '@bkbdev/plugin-react-query',
    ])
      expect(readme).toContain(name);
    expect(readme).not.toMatch(/@bkb\/(core|cli|plugin)/);
  });

  it('is about using BKB: no project status, evidence or release process', () => {
    expect(readme).not.toMatch(/verified|docs\/STATUS|TODO\.md|docs\/RELEASE|fixtures?\b/i);
  });

  it('says nothing about signing, Gatekeeper or notarization', () => {
    expect(readme).not.toMatch(/gatekeeper|notariz|code.?sign|signed/i);
  });
});
