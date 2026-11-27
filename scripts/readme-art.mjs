// `node scripts/readme-art.mjs`: writes docs/assets/hero-light.svg and hero-dark.svg from the
// template in scripts/readme-art/. `--check` reports a file that is out of date instead.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { renderHero } from './readme-art/hero.mjs';

const check = process.argv.includes('--check');
await mkdir('docs/assets', { recursive: true });
let stale = false;
for (const theme of /** @type {const} */ (['light', 'dark'])) {
  const file = `docs/assets/hero-${theme}.svg`;
  const next = renderHero(theme);
  const current = await readFile(file, 'utf8').catch(() => '');
  if (check) {
    stale ||= current !== next;
    console.log(`${current === next ? 'current' : 'out of date'}  ${file}`);
  } else {
    await writeFile(file, next);
    console.log(`wrote ${file} (${(next.length / 1024).toFixed(1)} KB)`);
  }
}
process.exit(stale ? 1 : 0);
