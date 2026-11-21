import { expect, it } from 'vitest';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { planBundle } from '../packages/agent/src/assets/generate';
import { prepareAssetManifest } from '../packages/agent/src/assets/prepare';
import { assetManifestSchema } from '../packages/protocol/src/assets-workbench';
import { artifactHarness } from './assets-harness';

it('previews an Expo Router export without executing CLI or Metro configuration', async () => {
  const fixture = await artifactHarness();
  try {
    await mkdir(join(fixture.root, 'node_modules/expo/bin'), { recursive: true });
    await mkdir(join(fixture.root, 'node_modules/expo-router'), { recursive: true });
    await writeFile(
      join(fixture.root, 'node_modules/expo/bin/cli'),
      'throw new Error("CLI must not run during preview");',
    );
    await writeFile(join(fixture.root, 'node_modules/expo-router/entry.js'), 'export {};');
    await writeFile(
      join(fixture.root, 'package.json'),
      JSON.stringify({ main: 'expo-router/entry' }),
    );
    await writeFile(
      join(fixture.root, 'metro.config.js'),
      'throw new Error("Config must not run during preview");',
    );
    const input = {
      workspaceId: fixture.project.workspaceId,
      node: process.execPath,
      entry: 'unused.js',
      platform: 'android' as const,
      dev: false,
    };
    const plan = await planBundle(
      { ...fixture.project, framework: 'expo' },
      input,
      '/owned-output',
    );
    expect(plan.args).toContain('export');
    expect(plan.args).toContain('--no-bytecode');
    expect(plan.args).toContain('--source-maps');
    expect(plan.args).not.toContain('--dev');
    expect(plan.entry).toBe('node_modules/expo-router/entry.js');
  } finally {
    await fixture.cleanup();
  }
});

it('prepares bounded manifests for existing artifacts without overwriting an existing manifest', async () => {
  const fixture = await artifactHarness();
  try {
    await writeFile(
      join(fixture.root, 'package.json'),
      JSON.stringify({ dependencies: { 'react-native': '0.70.15' } }),
    );
    const directory = join(fixture.root, 'prepared');
    await mkdir(directory);
    await writeFile(join(directory, 'bundle.js'), 'console.info("bundle");');
    const input = {
      project: fixture.root,
      directory,
      bundle: 'bundle.js',
      platform: 'android' as const,
      mode: 'production' as const,
      format: 'javascript' as const,
      configuration: 'declared-minified-release',
    };
    const filename = await prepareAssetManifest(input);
    const manifest = assetManifestSchema.parse(JSON.parse(await readFile(filename, 'utf8')));
    expect(manifest.bundle.sha256).toHaveLength(64);
    expect(manifest.sourceMap).toBeUndefined();
    expect(manifest.assets).toEqual([]);
    await expect(prepareAssetManifest(input)).rejects.toThrow('EEXIST');
    await expect(
      prepareAssetManifest({ ...input, assetsDirectory: '../build/../../' }),
    ).rejects.toThrow('belong');
  } finally {
    await fixture.cleanup();
  }
});
