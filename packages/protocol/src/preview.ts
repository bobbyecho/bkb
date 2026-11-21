import { z } from 'zod';
const id = z.string().min(1).max(256);
export const previewRequestSchema = z.strictObject({
  workspaceId: id,
  targetId: id,
  runtimeInstanceId: id,
  deviceId: id,
  bindingId: id,
});
export const previewFrameSchema = z.strictObject({
  sessionId: z.uuid(),
  sequence: z.number().int().positive(),
  capturedAt: z.number().finite(),
  width: z.number().int().min(1).max(8192),
  height: z.number().int().min(1).max(8192),
  image: z.string().startsWith('data:image/png;base64,').max(22400000),
});
export type PreviewRequest = z.infer<typeof previewRequestSchema>;
export type PreviewFrame = z.infer<typeof previewFrameSchema>;
