import { z } from 'zod';

export const MAX_EXPLORER_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_EXPLORER_SCAN_BYTES = 64 * 1024 * 1024;
export const MAX_EXPLORER_SCAN_FILES = 2000;
export const MAX_EXPLORER_PREVIEW_PIXELS = 4 * 1024 * 1024;
const id = z.string().min(1).max(256);
export const explorerFileSchema = z.strictObject({
  path: z.string().min(1).max(4096),
  root: z.string().min(1).max(4096),
  workspaceRoot: z.string().min(1).max(4096),
  bytes: z.number().int().min(0).max(MAX_EXPLORER_FILE_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  device: z.number(),
  inode: z.number(),
  modified: z.number(),
  changed: z.number(),
  extension: z.string().max(16),
});
export const explorerVariantMeasurementSchema = z.strictObject({
  status: z.enum(['available', 'unavailable']),
  reason: z.string().max(256).optional(),
  bytes: z.number().int().nonnegative().optional(),
  sha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  width: z.number().int().positive().max(1000000).optional(),
  height: z.number().int().positive().max(1000000).optional(),
  font: z
    .strictObject({
      format: z.enum(['TrueType', 'OpenType', 'WOFF', 'WOFF2']),
      family: z.string().max(256).optional(),
      subfamily: z.string().max(256).optional(),
    })
    .optional(),
  duplicateFiles: z.number().int().min(2).optional(),
});
export const explorerFileRequestSchema = z.strictObject({
  workspaceId: id,
  inventoryId: id,
  generation: id,
  entryId: id,
  variant: z.number().int().min(0).max(15),
});
export const explorerPreviewSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('image'),
    data: z
      .string()
      .max(200000)
      .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/),
    width: z.number().int().positive().max(160),
    height: z.number().int().positive().max(160),
  }),
  z.strictObject({
    kind: z.literal('font'),
    data: z
      .string()
      .max(2800000)
      .regex(/^data:font\/(?:ttf|otf|woff|woff2);base64,[A-Za-z0-9+/=]+$/),
  }),
  z.strictObject({ kind: z.literal('unavailable'), reason: z.string().min(1).max(256) }),
]);
export type ExplorerFile = z.infer<typeof explorerFileSchema>;
export type ExplorerFileRequest = z.infer<typeof explorerFileRequestSchema>;
export type ExplorerPreview = z.infer<typeof explorerPreviewSchema>;
export type ExplorerVariantMeasurement = z.infer<typeof explorerVariantMeasurementSchema>;
