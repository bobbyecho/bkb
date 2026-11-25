import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { expoRouterRoot } from '../packages/agent/src/assets/router-root';

let root = '';
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

async function app(packageJson: unknown, appJson?: unknown): Promise<string> {
  root = await mkdtemp(join(tmpdir(), 'bkb-router-'));
  await writeFile(join(root, 'package.json'), JSON.stringify(packageJson));
  if (appJson !== undefined) await writeFile(join(root, 'app.json'), JSON.stringify(appJson));
  return root;
}

const withRouter = { dependencies: { expo: '53.0.0', 'expo-router': '5.0.0' } };

describe('the Expo Router routes folder sent to Metro', () => {
  it('reads the expo-router plugin root from app.json', async () => {
    const project = await app(withRouter, {
      expo: { plugins: [['expo-router', { root: './src/routes' }], 'expo-font'] },
    });
    expect(await expoRouterRoot(project)).toBe('src/routes');
  });

  it('prefers extra.router.root', async () => {
    const project = await app(withRouter, { expo: { extra: { router: { root: 'screens' } } } });
    expect(await expoRouterRoot(project)).toBe('screens');
  });

  it('falls back to src/app when it exists, else app', async () => {
    const project = await app(withRouter);
    expect(await expoRouterRoot(project)).toBe('app');
    await mkdir(join(project, 'src', 'app'), { recursive: true });
    expect(await expoRouterRoot(project)).toBe('src/app');
  });

  it('ignores a root outside the app', async () => {
    const project = await app(withRouter, {
      expo: { plugins: [['expo-router', { root: '../elsewhere' }]] },
    });
    expect(await expoRouterRoot(project)).toBe('app');
  });

  it('sends nothing for an app without Expo Router', async () => {
    const project = await app({ dependencies: { expo: '53.0.0' } });
    expect(await expoRouterRoot(project)).toBeUndefined();
  });
});
