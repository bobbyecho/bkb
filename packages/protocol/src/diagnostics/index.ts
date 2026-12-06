import { z } from 'zod';
import { MAX_FRAME_BYTES } from '../wire';
import { parseJsonFrame } from '../json';
import { diagnosticCapabilitySchema } from './capabilities';
import {
  diagnosticCommandSchema,
  diagnosticReplySchema,
  diagnosticCancelSchema,
  diagnosticEventSchema,
} from './messages';

export * from './common';
export * from './assets';
export * from './storage';
export type * from './storage-provider';
export * from './renders';
export * from './state-stores';
export * from './query-cache';
export * from './sqlite';
export * from './plugin-payloads';
export * from './capabilities';
export * from './messages';
export * from './ownership';

export const diagnosticMessageSchema = z.union([
  diagnosticCommandSchema,
  diagnosticReplySchema,
  diagnosticCancelSchema,
  diagnosticEventSchema,
  diagnosticCapabilitySchema,
]);
export type DiagnosticMessage = z.infer<typeof diagnosticMessageSchema>;

export function parseDiagnosticFrame(frame: string): DiagnosticMessage {
  if (
    frame.length > MAX_FRAME_BYTES ||
    new TextEncoder().encode(frame).byteLength > MAX_FRAME_BYTES
  )
    throw new Error('Diagnostic message exceeds the UTF-8 frame limit');
  return diagnosticMessageSchema.parse(parseJsonFrame(frame));
}
