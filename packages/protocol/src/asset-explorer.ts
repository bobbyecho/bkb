import { z } from 'zod';
import {
  explorerFileSchema,
  explorerFileRequestSchema,
  explorerVariantMeasurementSchema,
} from './asset-files';
import type { ExplorerFileRequest, ExplorerPreview } from './asset-files';
export * from './asset-files';
import {
  MAX_ASSET_ENTRIES,
  MAX_ASSET_INVENTORIES,
  MAX_ASSET_PAGE_ENTRIES,
  MAX_ASSET_REGISTRATIONS,
} from './asset-registration';
export * from './asset-registration';

const id = z.string().min(1).max(256);
const hint = z.string().min(1).max(2048);
export const assetRegistrationSchema = z.strictObject({
  id,
  name: z.string().min(1).max(256),
  type: z.string().regex(/^[a-zA-Z0-9]{1,16}$/),
  scales: z.array(z.number().positive().max(64)).min(1).max(16),
  width: z.number().nonnegative().max(1000000).optional(),
  height: z.number().nonnegative().max(1000000).optional(),
});
export const explorerEntrySchema = z.strictObject({
  id,
  name: hint,
  extension: z.string().max(16),
  kind: z.enum(['image', 'font', 'media', 'other']),
  pathHint: hint.optional(),
  variants: z
    .array(
      z.strictObject({
        scale: z.number().positive().max(64),
        pathHint: hint.optional(),
        measurement: explorerVariantMeasurementSchema.optional(),
      }),
    )
    .min(1)
    .max(16),
  width: z.number().nonnegative().max(1000000).optional(),
  height: z.number().nonnegative().max(1000000).optional(),
  observation: z.enum(['graph-member', 'registered-not-visibility']),
  byteBasis: z.enum(['unavailable', 'development-files']),
  measuredBytes: z.number().int().nonnegative().optional(),
});
const explorerSummaryShape = {
  id,
  version: z.literal(1),
  workspaceId: id,
  generation: id,
  status: z.enum(['loading', 'ready', 'cancelled', 'error', 'disconnected']),
  entryCount: z.number().int().min(0).max(MAX_ASSET_ENTRIES),
  capturedAt: z.number().finite(),
  adapter: z.string().max(128),
  error: z.string().max(512).optional(),
  measurement: z
    .strictObject({
      status: z.enum(['running', 'ready', 'cancelled', 'error']),
      measuredFiles: z.number().int().nonnegative(),
      unavailableFiles: z.number().int().nonnegative(),
      readBytes: z.number().int().nonnegative(),
      reason: z.string().max(256).optional(),
    })
    .optional(),
};
export const explorerSummarySchema = z.discriminatedUnion('source', [
  z.strictObject({
    ...explorerSummaryShape,
    source: z.literal('metro-graph'),
    coverage: z.literal('entry-platform-graph'),
    endpoint: z.string().min(1).max(2048),
    entry: z.string().min(1).max(512),
    platform: z.enum(['android', 'ios']),
  }),
  z.strictObject({
    ...explorerSummaryShape,
    source: z.literal('runtime-registration'),
    coverage: z.literal('app-registered-subset'),
    targetId: id,
    runtimeInstanceId: id,
    registryId: id,
  }),
]);
export const explorerActionSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('state'), workspaceId: id }),
  z.strictObject({
    operation: z.literal('collect'),
    workspaceId: id,
    endpoint: z.string().max(2048),
    entry: z.string().min(1).max(512),
    platform: z.enum(['android', 'ios']),
  }),
  z.strictObject({ operation: z.literal('cancel'), workspaceId: id, inventoryId: id }),
  z.strictObject({ operation: z.literal('forget'), workspaceId: id, inventoryId: id }),
  z.strictObject({
    operation: z.literal('measure'),
    workspaceId: id,
    inventoryId: id,
    generation: id,
  }),
  z.strictObject({ operation: z.literal('file'), ...explorerFileRequestSchema.shape }),
  z.strictObject({
    operation: z.literal('page'),
    workspaceId: id,
    inventoryId: id,
    generation: id,
    offset: z.number().int().min(0).max(MAX_ASSET_ENTRIES),
  }),
]);
export const explorerResultSchema = z.strictObject({
  inventories: z.array(explorerSummarySchema).max(MAX_ASSET_INVENTORIES),
  file: explorerFileSchema.optional(),
  page: z
    .strictObject({
      inventoryId: id,
      generation: id,
      entries: z.array(explorerEntrySchema).max(MAX_ASSET_PAGE_ENTRIES),
      total: z.number().int().min(0).max(MAX_ASSET_ENTRIES),
      nextOffset: z.number().int().min(0).max(MAX_ASSET_ENTRIES).optional(),
    })
    .optional(),
});
export const assetRegistryHelloSchema = z.strictObject({ version: z.literal(1), registryId: id });
export const assetRegistrationMessageSchema = z.strictObject({
  type: z.literal('asset-register'),
  version: z.literal(1),
  registryId: id,
  sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  entries: z.array(assetRegistrationSchema).min(1).max(MAX_ASSET_REGISTRATIONS),
});
export type ExplorerEntry = z.infer<typeof explorerEntrySchema>;
export type ExplorerSummary = z.infer<typeof explorerSummarySchema>;
export type ExplorerAction = z.infer<typeof explorerActionSchema>;
export type ExplorerResult = z.infer<typeof explorerResultSchema>;
export type AssetRegistration = z.infer<typeof assetRegistrationSchema>;
export interface AssetExplorerApi {
  entry(workspaceId: string): Promise<string>;
  request(action: ExplorerAction): Promise<ExplorerResult>;
  preview(input: ExplorerFileRequest): Promise<ExplorerPreview>;
  openSource(input: ExplorerFileRequest): Promise<void>;
}
