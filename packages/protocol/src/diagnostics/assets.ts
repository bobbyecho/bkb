import { z } from 'zod';
import {
  artifactScopeSchema,
  diagnosticCountSchema,
  diagnosticIdSchema,
  diagnosticPageShape,
  diagnosticPageRequestShape,
  MAX_DIAGNOSTIC_PAGE_ITEMS,
} from './common';

export const assetMeasurementSchema = z.strictObject({
  platform: z.enum(['android', 'ios']),
  buildMode: z.enum(['development', 'production']),
  format: z.enum(['javascript', 'hermes-bytecode']),
  basis: z.enum(['file-bytes', 'gzip-bytes', 'brotli-bytes']),
});
export const assetsCommandSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('assets.analyze') }),
  z.strictObject({ operation: z.literal('assets.page'), ...diagnosticPageRequestShape }),
  z.strictObject({ operation: z.literal('assets.compare'), baseline: artifactScopeSchema }),
]);
export const assetsSummarySchema = z
  .strictObject({
    kind: z.literal('assets.summary'),
    measurement: assetMeasurementSchema,
    bundleBytes: diagnosticCountSchema,
    sourceMapBytes: diagnosticCountSchema.optional(),
    shippedAssetBytes: diagnosticCountSchema.optional(),
    attribution: z.enum(['approximate-generated-ranges', 'unavailable']),
    unattributedBytes: diagnosticCountSchema.optional(),
  })
  .refine(
    (summary) =>
      summary.unattributedBytes === undefined || summary.unattributedBytes <= summary.bundleBytes,
    'Unattributed bytes exceed the bundle',
  )
  .refine(
    (summary) =>
      summary.attribution === 'unavailable' ||
      (summary.measurement.basis === 'file-bytes' &&
        summary.measurement.format === 'javascript' &&
        summary.unattributedBytes !== undefined),
    'Generated range attribution requires a JS file basis and an explicit remainder',
  );
export const assetEntrySchema = z.strictObject({
  entryId: diagnosticIdSchema,
  category: z.enum(['module', 'asset']),
  pathHint: z.string().min(1).max(4096),
  bytes: diagnosticCountSchema,
  attribution: z.enum(['measured-file', 'approximate-generated-range']),
  contentSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
export const assetsPageSchema = z.strictObject({
  kind: z.literal('assets.page'),
  entries: z.array(assetEntrySchema).max(MAX_DIAGNOSTIC_PAGE_ITEMS),
  ...diagnosticPageShape,
});
export const assetsComparisonSchema = z.strictObject({
  kind: z.literal('assets.comparison'),
  baseline: artifactScopeSchema,
  measurement: assetMeasurementSchema,
  baselineBytes: diagnosticCountSchema,
  currentBytes: diagnosticCountSchema,
});
export const assetsResultSchema = z.discriminatedUnion('kind', [
  assetsSummarySchema,
  assetsPageSchema,
  assetsComparisonSchema,
]);

export type AssetMeasurement = z.infer<typeof assetMeasurementSchema>;

export function canCompareAssetMeasurements(
  first: AssetMeasurement,
  second: AssetMeasurement,
): boolean {
  return (
    first.platform === second.platform &&
    first.buildMode === second.buildMode &&
    first.format === second.format &&
    first.basis === second.basis
  );
}
