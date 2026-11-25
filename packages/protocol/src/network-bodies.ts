import { z } from 'zod';
export { NETWORK_BODY_FRAME_BYTES, NETWORK_PREVIEW_BYTES } from './network-provider';

// The agent keeps the full bodies the SDK sends (see network-provider.ts) and the full values of
// long console arguments (see log-values.ts) in memory, up to one desktop preference, and the
// desktop reads them back in parts.

// Characters per read reply to the desktop: at most 3 bytes each, so well under a frame.
export const NETWORK_BODY_READ_CHARACTERS = 64 * 1024;
export const NETWORK_BODY_LIMITS_MB = [25, 50, 100, 200, 500] as const;
export const DEFAULT_NETWORK_BODY_LIMIT_MB = 100;
export const NETWORK_BODY_GONE =
  'The full body is no longer kept (evicted or the app reloaded). Copy copies the preview.';
export const NETWORK_BODY_ARRIVING =
  'The full body is still arriving from the app. Try again in a moment.';

const bodyId = z.string().min(1).max(64);
const identifier = z.string().min(1).max(256);

// SDK to agent: one part of a full body, in order from index 0; `last` closes it.
export const networkBodyChunkSchema = z.strictObject({
  type: z.literal('network-body'),
  // What the text belongs to: a Network body (the default) or a long console argument.
  kind: z.enum(['network', 'log']).optional(),
  bodyId,
  index: z.number().int().nonnegative(),
  last: z.boolean(),
  text: z.string(),
});
export type NetworkBodyChunk = z.infer<typeof networkBodyChunkSchema>;

// Desktop to agent: read the full body from `offset` (characters).
export const networkBodyRequestSchema = z.strictObject({
  workspaceId: identifier,
  targetId: identifier,
  bodyId,
  offset: z.number().int().nonnegative(),
});
export type NetworkBodyRequest = z.infer<typeof networkBodyRequestSchema>;

export const networkBodyReplySchema = z.strictObject({
  text: z.string().max(NETWORK_BODY_READ_CHARACTERS),
  // Length of the whole text in characters.
  length: z.number().int().nonnegative(),
  done: z.boolean(),
});
export type NetworkBodyReply = z.infer<typeof networkBodyReplySchema>;

export const networkBodyLimitSchema = z
  .number()
  .int()
  .refine((value) => (NETWORK_BODY_LIMITS_MB as readonly number[]).includes(value));
