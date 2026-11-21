import { z } from 'zod';
import { artifactScopeSchema } from './diagnostics/common';
import { assetsSummarySchema, canCompareAssetMeasurements } from './diagnostics/assets';

const id = z.string().min(1).max(256);
const path = z.string().min(1).max(4096);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const fileSchema = z.strictObject({ path, sha256: digest });
export const assetManifestSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    workspaceRoot: path,
    build: z.strictObject({
      id,
      label: z.string().min(1).max(128),
      platform: z.enum(['android', 'ios']),
      mode: z.enum(['development', 'production']),
      framework: z.enum(['react-native', 'expo']),
      format: z.enum(['javascript', 'hermes-bytecode']),
      configurationSha256: digest,
      reactNativeVersion: id,
      expoVersion: id.optional(),
    }),
    assetCoverage: z.enum(['cli-output', 'declared-list', 'not-provided']).default('declared-list'),
    bundle: fileSchema,
    sourceMap: fileSchema.optional(),
    assets: z
      .array(
        fileSchema.extend({
          logicalName: path,
          extension: z.string().min(1).max(32).optional(),
          scale: z.number().positive().max(100).optional(),
          platform: z.enum(['android', 'ios', 'universal']).optional(),
        }),
      )
      .max(5000),
  })
  .refine(
    (manifest) => manifest.assetCoverage !== 'not-provided' || manifest.assets.length === 0,
    'An unavailable inventory cannot declare asset entries',
  );
export const assetRowSchema = z.strictObject({
  id,
  category: z.enum(['module', 'package', 'asset']),
  name: path,
  bytes: z.number().int().nonnegative(),
  packageName: z.string().max(512),
  sha256: digest.optional(),
  duplicateGroup: digest.optional(),
  logicalName: path.optional(),
  extension: z.string().min(1).max(32).optional(),
  scale: z.number().positive().optional(),
  platform: z.string().max(32).optional(),
  source: z
    .strictObject({
      file: path,
      line: z.number().int().positive(),
      column: z.number().int().positive(),
      sha256: digest.optional(),
    })
    .optional(),
  deltaBytes: z.number().int().optional(),
  change: z.enum(['added', 'removed', 'changed', 'unchanged']).optional(),
});
export const assetSnapshotSchema = z.strictObject({
  id,
  scope: artifactScopeSchema,
  build: assetManifestSchema.shape.build,
  createdAt: z.string(),
  summary: assetsSummarySchema,
  gzipBytes: z.number().int().nonnegative(),
  brotliBytes: z.number().int().nonnegative(),
  manifestSha256: digest,
  bundleSha256: digest,
  sourceMapSha256: digest.optional(),
  moduleCount: z.number().int().nonnegative(),
  assetCount: z.number().int().nonnegative(),
  assetCoverage: assetManifestSchema.shape.assetCoverage,
  duplicateFileCount: z.number().int().nonnegative(),
  notices: z.array(z.string().max(1024)).max(20),
});
export const assetJobSchema = z.strictObject({
  id,
  workspaceId: id,
  status: z.enum(['running', 'completed', 'cancelled', 'failed']),
  phase: z.string().max(256),
  error: z.string().max(1024).optional(),
  snapshotId: id.optional(),
});
export const assetStateSchema = z.strictObject({
  snapshots: z.array(assetSnapshotSchema).max(8),
  jobs: z.array(assetJobSchema).max(8),
});
export const assetQuerySchema = z.strictObject({
  workspaceId: id,
  snapshotId: id,
  baselineId: id.optional(),
  mode: z.enum(['module', 'package', 'asset', 'changes']),
  search: z.string().max(256),
  offset: z.number().int().min(0).max(100000),
});
export const assetPageSchema = z.strictObject({
  rows: z.array(assetRowSchema).max(50),
  total: z.number().int().nonnegative(),
  nextOffset: z.number().int().optional(),
});
export const assetGenerateSchema = z.strictObject({
  workspaceId: id,
  node: path,
  entry: path,
  platform: z.enum(['android', 'ios']),
  dev: z.boolean(),
});
export type AssetManifest = z.infer<typeof assetManifestSchema>;
export type AssetRow = z.infer<typeof assetRowSchema>;
export type AssetSnapshot = z.infer<typeof assetSnapshotSchema>;
export type AssetJob = z.infer<typeof assetJobSchema>;
export type AssetState = z.infer<typeof assetStateSchema>;
export type AssetQuery = z.infer<typeof assetQuerySchema>;
export type AssetPage = z.infer<typeof assetPageSchema>;
export type AssetGenerate = z.infer<typeof assetGenerateSchema>;
export interface AssetReport {
  snapshot: AssetSnapshot;
  rows: AssetRow[];
}
export interface AssetsWorkbenchApi {
  state(workspaceId: string): Promise<AssetState>;
  import(workspaceId: string): Promise<string | null>;
  generate(input: AssetGenerate): Promise<string>;
  preview(input: AssetGenerate): Promise<string>;
  chooseNode(): Promise<string | null>;
  cancel(workspaceId: string, jobId: string): Promise<void>;
  forget(workspaceId: string, snapshotId: string): Promise<void>;
  page(query: AssetQuery): Promise<AssetPage>;
  openSource(workspaceId: string, snapshotId: string, rowId: string): Promise<void>;
}

export function getAssetComparisonProblem(
  first: AssetSnapshot,
  second: AssetSnapshot,
): string | null {
  if (
    first.scope.workspaceId !== second.scope.workspaceId ||
    first.scope.projectId !== second.scope.projectId
  )
    return 'Snapshots have different workspace ownership.';
  if (!canCompareAssetMeasurements(first.summary.measurement, second.summary.measurement))
    return 'Snapshots have different platforms, build modes, formats or byte bases.';
  if (first.build.configurationSha256 !== second.build.configurationSha256)
    return 'Snapshots have different build configurations.';
  if ((first.assetCoverage === 'not-provided') !== (second.assetCoverage === 'not-provided'))
    return 'Snapshots have different asset inventory coverage.';
  return null;
}
