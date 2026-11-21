import { resolveExpoEntry } from './entry';
import { createRequire } from 'node:module';
import { readdir, realpath, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep, extname } from 'node:path';
import type { Project } from '@bkb/protocol';
import type { AssetGenerate, AssetManifest } from '@bkb/protocol/assets-workbench';
import { assetManifestSchema } from '@bkb/protocol/assets-workbench';
import {
  isInside,
  readBounded,
  sha256,
  MAX_ASSET_BYTES,
  MAX_BUNDLE_BYTES,
  MAX_MAP_BYTES,
} from './files';
import { z } from 'zod';

export interface BundlePlan {
  executable: string;
  args: string[];
  root: string;
  output: string;
  entry: string;
  configDigest: string;
}
export async function planBundle(
  project: Project,
  input: AssetGenerate,
  output: string,
): Promise<BundlePlan> {
  const root = await realpath(project.root);
  if (!isAbsolute(input.node)) throw new Error('Choose an absolute Node executable path.');
  const executable = await realpath(input.node);
  const require = createRequire(join(root, 'package.json'));
  const cli =
    project.framework === 'expo'
      ? require.resolve('expo/bin/cli')
      : require.resolve('react-native/cli.js');
  const metadata = z
    .object({ main: z.string().optional() })
    .parse(JSON.parse((await readBounded(join(root, 'package.json'), 65536)).toString('utf8')));
  const entryFile =
    project.framework === 'expo'
      ? resolveExpoEntry(
          (id) => require.resolve(id),
          metadata.main ?? 'node_modules/expo/AppEntry.js',
        )
      : await realpath(resolve(root, input.entry));
  if (project.framework !== 'expo' && !isInside(root, entryFile))
    throw new Error('The entry file must belong to the application workspace.');
  const args = bundleArguments(
    cli,
    input,
    output,
    relative(root, entryFile),
    project.framework === 'expo',
  );
  const config: Record<string, string> = {};
  for (const file of [
    'metro.config.js',
    'metro.config.cjs',
    'babel.config.js',
    'babel.config.cjs',
    'app.json',
  ]) {
    try {
      config[file] = sha256(await readBounded(join(root, file), 1024 * 1024));
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
  }
  return {
    executable,
    args,
    root,
    output,
    entry: relative(root, entryFile),
    configDigest: sha256(
      JSON.stringify({
        framework: project.framework,
        entry: relative(root, entryFile),
        platform: input.platform,
        dev: input.dev,
        config,
      }),
    ),
  };
}
export async function listOutputFiles(
  directory: string,
  prefix = '',
  budget = { entries: 0 },
): Promise<string[]> {
  if (prefix.split(sep).length > 16) throw new Error('Output directory nesting exceeds the limit.');
  const files: string[] = [];
  for (const entry of await readdir(join(directory, prefix), { withFileTypes: true })) {
    if (++budget.entries > 12000) throw new Error('Output directory entry limit exceeded.');
    if (entry.isSymbolicLink()) throw new Error('Generated output contains a symbolic link.');
    const file = join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...(await listOutputFiles(directory, file, budget)));
    else if (entry.isFile()) files.push(file);
    if (files.length > 6000) throw new Error('Generated output file limit exceeded.');
  }
  return files;
}
const expoMetadataSchema = z.object({
  version: z.literal(0),
  bundler: z.literal('metro'),
  fileMetadata: z.record(
    z.string(),
    z.object({
      bundle: z.string(),
      assets: z.array(z.object({ path: z.string(), ext: z.string().optional() })).max(5000),
    }),
  ),
});
export async function writeGeneratedManifest(
  project: Project,
  input: AssetGenerate,
  plan: BundlePlan,
  buildId: string,
  signal?: AbortSignal,
): Promise<string> {
  const files = await listOutputFiles(plan.output);
  let bundle = 'main.jsbundle';
  const extensions = new Map<string, string>();
  let assets = files.filter((file) => file.startsWith('assets/'));
  if (project.framework === 'expo') {
    const metadata = expoMetadataSchema.parse(
      JSON.parse(
        (await readBounded(join(plan.output, 'metadata.json'), 1024 * 1024)).toString('utf8'),
      ),
    );
    const platform = metadata.fileMetadata[input.platform];
    if (!platform) throw new Error('Expo export has no requested platform.');
    bundle = platform.bundle;
    for (const asset of platform.assets) if (asset.ext) extensions.set(asset.path, asset.ext);
    assets = [...new Set(platform.assets.map((asset) => asset.path))];
  }
  let totalOutputBytes = 0;
  const fileRecord = async (
    path: string,
    limit: number,
  ): Promise<{ path: string; sha256: string }> => {
    signal?.throwIfAborted();
    const file = await realpath(resolve(plan.output, path));
    if (!isInside(plan.output, file))
      throw new Error('Export metadata points outside owned output.');
    const bytes = await readBounded(file, limit);
    signal?.throwIfAborted();
    totalOutputBytes += bytes.length;
    if (totalOutputBytes > 448 * 1024 * 1024)
      throw new Error('Generated artifact total exceeds the byte budget.');
    return { path, sha256: sha256(bytes) };
  };
  const assetRecords: AssetManifest['assets'] = [];
  for (const path of assets) {
    const record = await fileRecord(path, MAX_ASSET_BYTES);
    assetRecords.push({
      ...record,
      logicalName: path,
      ...((extensions.get(path) ?? extname(path).slice(1))
        ? { extension: extensions.get(path) ?? extname(path).slice(1) }
        : {}),
      platform: input.platform,
      ...scaleForPath(path),
    });
  }
  const manifest = assetManifestSchema.parse({
    schemaVersion: 1,
    assetCoverage: 'cli-output',
    workspaceRoot: project.root,
    build: {
      id: buildId,
      label: project.name + ' / ' + input.platform,
      platform: input.platform,
      mode: input.dev ? 'development' : 'production',
      framework: project.framework,
      format: 'javascript',
      configurationSha256: plan.configDigest,
      reactNativeVersion: project.reactNativeVersion,
      ...(project.expoVersion ? { expoVersion: project.expoVersion } : {}),
    },
    bundle: await fileRecord(bundle, MAX_BUNDLE_BYTES),
    sourceMap: await fileRecord(bundle + '.map', MAX_MAP_BYTES),
    assets: assetRecords,
  });
  const filename = join(plan.output, 'bkb-assets.json');
  await writeFile(filename, JSON.stringify(manifest, null, 2), { mode: 0o600 });
  return filename;
}
export function scaleForPath(path: string): { scale?: number } {
  const match = /@(\d+(?:\.\d+)?)x\.[^/]+$/.exec(path);
  if (match) return { scale: Number(match[1]) };
  const density = /drawable-(mdpi|hdpi|xhdpi|xxhdpi|xxxhdpi)\//.exec(path)?.[1];
  const scales: Record<string, number> = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  return density && scales[density] ? { scale: scales[density] } : {};
}

function bundleArguments(
  cli: string,
  input: AssetGenerate,
  output: string,
  entry: string,
  isExpo: boolean,
): string[] {
  return isExpo
    ? [
        cli,
        'export',
        '--platform',
        input.platform,
        '--output-dir',
        output,
        '--source-maps',
        '--no-bytecode',
        '--max-workers',
        '2',
        ...(input.dev ? ['--dev'] : []),
      ]
    : [
        cli,
        'bundle',
        '--entry-file',
        entry,
        '--platform',
        input.platform,
        '--dev',
        String(input.dev),
        '--bundle-output',
        join(output, 'main.jsbundle'),
        '--sourcemap-output',
        join(output, 'main.jsbundle.map'),
        '--assets-dest',
        join(output, 'assets'),
        '--max-workers',
        '2',
      ];
}
