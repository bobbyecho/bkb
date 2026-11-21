import { realpath } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { assetManifestSchema, assetSnapshotSchema } from '@bkb/protocol/assets-workbench';
import type { AssetManifest, AssetReport, AssetRow } from '@bkb/protocol/assets-workbench';
import {
  MAX_ASSET_BYTES,
  MAX_BUNDLE_BYTES,
  MAX_MAP_BYTES,
  readArtifact,
  readBounded,
  sha256,
} from './files';
import { attributeBundle } from './source-map';

export async function analyzeArtifacts(
  manifestFile: string,
  project: { id: string; workspaceId: string; root: string; framework: string },
  snapshotId: string,
): Promise<AssetReport> {
  const canonical = await realpath(manifestFile);
  const root = dirname(canonical);
  const manifestBytes = await readBounded(canonical, 2 * 1024 * 1024);
  const manifest = assetManifestSchema.parse(JSON.parse(manifestBytes.toString('utf8')));
  if (
    (await realpath(resolve(root, manifest.workspaceRoot))) !== (await realpath(project.root)) ||
    manifest.build.framework !== project.framework
  )
    throw new Error('Artifact provenance does not match this registered workspace.');
  const bundle = await readArtifact(root, manifest.bundle, MAX_BUNDLE_BYTES);
  const mapBytes = manifest.sourceMap
    ? await readArtifact(root, manifest.sourceMap, MAX_MAP_BYTES)
    : undefined;
  const modules = moduleRows(bundle, mapBytes, manifest, root, project.root);
  const assets = await inventoryAssets(root, manifest);
  const attributed = modules.reduce((total, row) => total + row.bytes, 0);
  if (attributed > bundle.length) throw new Error('Source-map attribution exceeds the bundle.');
  const digest = sha256(manifestBytes);
  const snapshot = assetSnapshotSchema.parse({
    id: snapshotId,
    scope: {
      kind: 'artifact',
      projectId: project.id,
      workspaceId: project.workspaceId,
      artifactId: snapshotId,
      buildId: manifest.build.id,
      sha256: digest,
    },
    build: manifest.build,
    createdAt: new Date().toISOString(),
    summary: {
      kind: 'assets.summary',
      measurement: {
        platform: manifest.build.platform,
        buildMode: manifest.build.mode,
        format: manifest.build.format,
        basis: 'file-bytes',
      },
      bundleBytes: bundle.length,
      ...(mapBytes ? { sourceMapBytes: mapBytes.length } : {}),
      ...(manifest.assetCoverage !== 'not-provided'
        ? { shippedAssetBytes: assets.reduce((total, row) => total + row.bytes, 0) }
        : {}),
      attribution: modules.length ? 'approximate-generated-ranges' : 'unavailable',
      unattributedBytes: bundle.length - attributed,
    },
    gzipBytes: gzipSync(bundle).length,
    brotliBytes: brotliCompressSync(bundle).length,
    manifestSha256: digest,
    bundleSha256: sha256(bundle),
    ...(mapBytes ? { sourceMapSha256: sha256(mapBytes) } : {}),
    moduleCount: modules.length,
    assetCount: assets.length,
    assetCoverage: manifest.assetCoverage,
    duplicateFileCount: assets.filter((row) => row.duplicateGroup).length,
    notices: [
      'Module sizes approximate generated source-map ranges; unmapped bytes remain unattributed.',
      'Asset inclusion follows the manifest. No unused-asset claim is made.',
      'Checksums verify the declared artifact pair; compiler provenance is supplied by its producer.',
    ],
  });
  return { snapshot, rows: [...modules, ...packageRows(modules), ...assets] };
}
async function inventoryAssets(root: string, manifest: AssetManifest): Promise<AssetRow[]> {
  const rows: AssetRow[] = [];
  const paths = new Set<string>();
  let total = 0;
  for (const asset of manifest.assets) {
    const canonical = await realpath(resolve(root, asset.path));
    if (paths.has(canonical)) throw new Error('Manifest lists the same asset file more than once.');
    paths.add(canonical);
    const bytes = await readArtifact(root, asset, MAX_ASSET_BYTES);
    total += bytes.length;
    if (total > 256 * 1024 * 1024) throw new Error('Total asset bytes exceed the import budget.');
    rows.push({
      id: sha256('asset:' + asset.path),
      category: 'asset',
      name: asset.path,
      logicalName: asset.logicalName,
      ...(asset.extension ? { extension: asset.extension } : {}),
      bytes: bytes.length,
      packageName: '',
      sha256: asset.sha256,
      ...(asset.scale ? { scale: asset.scale } : {}),
      ...(asset.platform ? { platform: asset.platform } : {}),
    });
  }
  const counts = new Map<string, number>();
  for (const row of rows) if (row.sha256) counts.set(row.sha256, (counts.get(row.sha256) ?? 0) + 1);
  return rows.map((row) =>
    row.sha256 && (counts.get(row.sha256) ?? 0) > 1 ? { ...row, duplicateGroup: row.sha256 } : row,
  );
}
function packageRows(modules: AssetRow[]): AssetRow[] {
  const groups = new Map<string, AssetRow>();
  for (const row of modules) {
    const group = groups.get(row.packageName) ?? {
      id: sha256('package:' + row.packageName),
      category: 'package' as const,
      name: row.packageName,
      bytes: 0,
      packageName: row.packageName,
    };
    group.bytes += row.bytes;
    groups.set(group.name, group);
  }
  return [...groups.values()];
}

function moduleRows(
  bundle: Buffer,
  mapBytes: Buffer | undefined,
  manifest: AssetManifest,
  root: string,
  projectRoot: string,
): AssetRow[] {
  if (manifest.build.format === 'javascript') {
    const code = new TextDecoder('utf8', { fatal: true }).decode(bundle);
    if (code.includes('\0')) throw new Error('Binary bundles require the bytecode format.');
    if (mapBytes) {
      const mapHeader: unknown = JSON.parse(mapBytes.toString('utf8'));
      if (
        typeof mapHeader === 'object' &&
        mapHeader !== null &&
        'file' in mapHeader &&
        typeof mapHeader.file === 'string' &&
        basename(mapHeader.file) !== basename(manifest.bundle.path)
      )
        throw new Error('Source-map filename does not match the bundle.');
    }
    if (mapBytes)
      return attributeBundle(
        code,
        mapBytes.toString('utf8'),
        resolve(root, manifest.sourceMap?.path ?? ''),
        projectRoot,
      );
  }
  return [];
}
