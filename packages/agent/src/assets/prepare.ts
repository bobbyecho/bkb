import { realpath, writeFile } from 'node:fs/promises';
import { join, relative, resolve, extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { assetManifestSchema } from '@bkb/protocol/assets-workbench';
import {
  isInside,
  readBounded,
  sha256,
  MAX_BUNDLE_BYTES,
  MAX_MAP_BYTES,
  MAX_ASSET_BYTES,
} from './files';
import { listOutputFiles, scaleForPath } from './generate';

export interface PrepareAssetManifest {
  project: string;
  directory: string;
  bundle: string;
  map?: string;
  assetsDirectory?: string;
  platform: 'android' | 'ios';
  mode: 'development' | 'production';
  format: 'javascript' | 'hermes-bytecode';
  configuration: string;
}
export async function prepareAssetManifest(input: PrepareAssetManifest): Promise<string> {
  const workspaceRoot = await realpath(input.project);
  const directory = await realpath(input.directory);
  const metadata = z
    .object({ dependencies: z.record(z.string(), z.string()) })
    .parse(
      JSON.parse(
        (await readBounded(join(workspaceRoot, 'package.json'), 1024 * 1024)).toString('utf8'),
      ),
    );
  const rn = metadata.dependencies['react-native'];
  if (!rn) throw new Error('Select a React Native or Expo application root.');
  let total = 0;
  const record = async (path: string, limit: number): Promise<{ path: string; sha256: string }> => {
    const file = await realpath(resolve(directory, path));
    if (!isInside(directory, file)) throw new Error('Input must belong to the artifact directory.');
    const bytes = await readBounded(file, limit);
    total += bytes.length;
    if (total > 448 * 1024 * 1024) throw new Error('Artifact byte budget exceeded.');
    return { path: relative(directory, file), sha256: sha256(bytes) };
  };
  const assetRoot = input.assetsDirectory
    ? await realpath(resolve(directory, input.assetsDirectory))
    : undefined;
  if (assetRoot && !isInside(directory, assetRoot))
    throw new Error('Assets directory must belong to the artifact directory.');
  const paths = assetRoot ? await listOutputFiles(assetRoot) : [];
  const assets = [];
  for (const path of paths) {
    const file = relative(directory, resolve(directory, input.assetsDirectory ?? '', path));
    assets.push({
      ...(await record(file, MAX_ASSET_BYTES)),
      logicalName: path,
      ...(extname(path) ? { extension: extname(path).slice(1) } : {}),
      platform: input.platform,
      ...scaleForPath(path),
    });
  }
  const manifest = assetManifestSchema.parse({
    schemaVersion: 1,
    assetCoverage: input.assetsDirectory ? 'declared-list' : 'not-provided',
    workspaceRoot,
    build: {
      id: randomUUID(),
      label: 'Imported ' + input.platform + ' build',
      platform: input.platform,
      mode: input.mode,
      format: input.format,
      framework: metadata.dependencies.expo ? 'expo' : 'react-native',
      configurationSha256: sha256(input.configuration),
      reactNativeVersion: rn,
      ...(metadata.dependencies.expo ? { expoVersion: metadata.dependencies.expo } : {}),
    },
    bundle: await record(input.bundle, MAX_BUNDLE_BYTES),
    ...(input.map ? { sourceMap: await record(input.map, MAX_MAP_BYTES) } : {}),
    assets,
  });
  const filename = join(directory, 'bkb-assets.json');
  await writeFile(filename, JSON.stringify(manifest, null, 2), { flag: 'wx', mode: 0o600 });
  return filename;
}
