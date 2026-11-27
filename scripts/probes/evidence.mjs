import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { execute } from './process.mjs';

async function describeInspectorSources(fixture) {
  const inputs = ['App.js', 'InspectorTarget.js', 'inspector-probe.js', 'babel.config.js'];
  const checksums = {};
  for (const filename of inputs)
    checksums[filename] = await checksumFile(join(fixture.root, filename));
  for (const filename of [
    'scripts/probes/source-metadata.cjs',
    'scripts/probes/inspector.mjs',
    'scripts/probes/preview.mjs',
    'scripts/probes/preview/main.cjs',
    'scripts/probes/preview/renderer.js',
    'scripts/probes/preview/index.html',
    'scripts/probes/preview/styles.css',
    'apps/desktop/dist/inspector-tools.cjs',
  ])
    checksums[filename] = await checksumFile(filename);
  return checksums;
}

export async function checksumFile(filename) {
  const checksum = createHash('sha256');
  for await (const chunk of createReadStream(filename)) checksum.update(chunk);
  return checksum.digest('hex');
}

export async function describeFixture(fixture, node) {
  async function packageVersion(name) {
    const manifest = JSON.parse(
      await readFile(join(fixture.root, 'node_modules', name, 'package.json'), 'utf8'),
    );
    return manifest.version;
  }
  return {
    workflow: fixture.expo ? 'expo-development-client-cng' : 'community-cli',
    node: execute(node, ['--version']).trim(),
    reactNative: await packageVersion('react-native'),
    react: await packageVersion('react'),
    sdk: await packageVersion('@bkbdev/core'),
    reactDevToolsBackend: await packageVersion('react-devtools-core'),
    appSourceSha256: await checksumFile(join(fixture.root, 'App.js')),
    lockfileSha256: await checksumFile(join(fixture.root, 'package-lock.json')),
    installedSdkSha256: await checksumFile(
      join(fixture.root, 'node_modules/@bkbdev/core/dist/index.js'),
    ),
    inspectorSources:
      process.env.BKB_INSPECTOR_PROBE === '1' ? await describeInspectorSources(fixture) : undefined,
  };
}
