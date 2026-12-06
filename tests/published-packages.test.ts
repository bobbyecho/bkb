import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const PUBLISHED = [
  ['packages/sdk', '@bkbdev/core'],
  ['packages/cli', '@bkbdev/cli'],
  ['packages/plugins/renders', '@bkbdev/plugin-renders'],
  ['packages/plugins/zustand', '@bkbdev/plugin-zustand'],
  ['packages/plugins/react-query', '@bkbdev/plugin-react-query'],
  ['packages/plugins/sqlite', '@bkbdev/plugin-sqlite'],
] as const;

const read = (path: string): string => readFileSync(path, 'utf8');

describe('published packages', () => {
  it.each(PUBLISHED)('%s is %s, public, MIT and linked to the repository', (folder, name) => {
    const manifest = JSON.parse(read(`${folder}/package.json`)) as Record<string, unknown>;
    expect(manifest.name).toBe(name);
    expect(manifest.private).toBe(false);
    expect(manifest.license).toBe('MIT');
    expect(manifest.publishConfig).toEqual({ access: 'public' });
    expect(manifest.repository).toMatchObject({
      url: 'git+https://github.com/bobbyecho/bkb.git',
      directory: folder,
    });
  });

  it.each(PUBLISHED)('%s ships the same LICENSE as the repository root', (folder) => {
    expect(read(`${folder}/LICENSE`)).toBe(read('LICENSE'));
  });

  it('keeps the `bkb` command name for the CLI', () => {
    const cli = JSON.parse(read('packages/cli/package.json')) as { bin: Record<string, string> };
    expect(Object.keys(cli.bin)).toEqual(['bkb']);
  });

  it('keeps internal packages private and unscoped from the npm scope', () => {
    for (const folder of ['apps/desktop', 'packages/agent', 'packages/protocol']) {
      const manifest = JSON.parse(read(`${folder}/package.json`)) as {
        name: string;
        private: boolean;
      };
      expect(manifest.private).toBe(true);
      expect(manifest.name.startsWith('@bkb/')).toBe(true);
    }
  });
});
