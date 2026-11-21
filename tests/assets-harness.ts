import { mkdtemp, mkdir, writeFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Project } from '../packages/protocol/src/models';
import { sha256 } from '../packages/agent/src/assets/files';
import { assetManifestSchema } from '../packages/protocol/src/assets-workbench';

export async function artifactHarness() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'bkb-assets-')));
  const project: Project = {
    id: 'project',
    workspaceId: 'workspace',
    root,
    name: 'test',
    token: 'private-pairing-token',
    framework: 'react-native',
    reactNativeVersion: '0.70.15',
    metroEndpoints: [],
  };
  const directory = join(root, 'build');
  await mkdir(directory);
  const bundle = '界();\n';
  const source = join(root, 'module.js');
  await writeFile(source, bundle);
  const sourceMap = JSON.stringify({
    version: 3,
    file: 'main.jsbundle',
    sources: [source],
    sourcesContent: [bundle],
    names: [],
    mappings: 'AAAA',
  });
  await writeFile(join(directory, 'main.jsbundle'), bundle);
  await writeFile(join(directory, 'main.jsbundle.map'), sourceMap);
  await writeFile(join(directory, 'one.png'), 'same asset bytes');
  await writeFile(join(directory, 'two.png'), 'same asset bytes');
  const manifest = assetManifestSchema.parse({
    schemaVersion: 1,
    workspaceRoot: root,
    build: {
      id: 'build',
      label: 'Test build',
      platform: 'android',
      mode: 'production',
      framework: 'react-native',
      format: 'javascript',
      configurationSha256: 'a'.repeat(64),
      reactNativeVersion: '0.70.15',
    },
    bundle: { path: 'main.jsbundle', sha256: sha256(bundle) },
    sourceMap: { path: 'main.jsbundle.map', sha256: sha256(sourceMap) },
    assets: ['one.png', 'two.png'].map((path) => ({
      path,
      sha256: sha256('same asset bytes'),
      logicalName: path,
      scale: 1,
      platform: 'android',
    })),
  });
  const filename = join(directory, 'bkb-assets.json');
  const save = async (): Promise<void> => {
    await writeFile(filename, JSON.stringify(manifest));
  };
  await save();
  return {
    root,
    project,
    directory,
    manifest,
    filename,
    bundle,
    save,
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}
