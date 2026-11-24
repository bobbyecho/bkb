import { z } from 'zod';

export const DIAGNOSTICS_VERSION = 1;
export const MAX_DIAGNOSTIC_PAGE_ITEMS = 100;
export const MAX_DIAGNOSTIC_VALUE_BYTES = 8192;
export const MAX_DIAGNOSTIC_REQUEST_MS = 60000;
export const diagnosticIdSchema = z.string().min(1).max(256);
export const diagnosticCountSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const diagnosticReasonSchema = z.string().min(1).max(1024);
export const diagnosticTextSchema = z
  .string()
  .max(MAX_DIAGNOSTIC_VALUE_BYTES)
  .refine(
    (value) => new TextEncoder().encode(value).byteLength <= MAX_DIAGNOSTIC_VALUE_BYTES,
    'Text exceeds the UTF-8 byte limit',
  );

export const runtimeScopeSchema = z.strictObject({
  kind: z.literal('runtime'),
  projectId: diagnosticIdSchema,
  workspaceId: diagnosticIdSchema,
  targetId: diagnosticIdSchema,
  runtimeInstanceId: diagnosticIdSchema,
});
export const artifactScopeSchema = z.strictObject({
  kind: z.literal('artifact'),
  projectId: diagnosticIdSchema,
  workspaceId: diagnosticIdSchema,
  artifactId: diagnosticIdSchema,
  buildId: diagnosticIdSchema,
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export const diagnosticScopeSchema = z.discriminatedUnion('kind', [
  runtimeScopeSchema,
  artifactScopeSchema,
]);

export const valuePreviewSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('available'),
    format: z.enum(['text', 'json', 'javascript-preview']),
    text: diagnosticTextSchema,
  }),
  z.strictObject({
    status: z.literal('truncated'),
    format: z.enum(['text', 'json', 'javascript-preview']),
    text: diagnosticTextSchema,
  }),
  z.strictObject({ status: z.literal('redacted') }),
  z.strictObject({ status: z.literal('unavailable'), reason: diagnosticReasonSchema }),
  z.strictObject({ status: z.literal('omitted'), reason: diagnosticReasonSchema }),
]);
// Where code is, as the Babel plugin recorded it: a path relative to the project root.
export const sourceLocationSchema = z.strictObject({
  file: z.string().min(1).max(4096),
  line: z.number().int().positive(),
  column: z.number().int().positive(),
});
export const providerIdentitySchema = z.strictObject({
  providerId: diagnosticIdSchema,
  providerInstanceId: diagnosticIdSchema,
  providerVersion: diagnosticIdSchema,
});
export const diagnosticEnvelopeShape = {
  diagnosticsVersion: z.literal(DIAGNOSTICS_VERSION),
  requestId: diagnosticIdSchema,
  captureId: diagnosticIdSchema,
  provider: providerIdentitySchema,
};
export const diagnosticPageShape = {
  nextCursor: diagnosticIdSchema.optional(),
  truncated: z.boolean(),
};
export const diagnosticPageRequestShape = {
  cursor: diagnosticIdSchema.optional(),
  limit: z.number().int().min(1).max(MAX_DIAGNOSTIC_PAGE_ITEMS),
};
export const diagnosticEventShape = {
  eventId: diagnosticIdSchema,
  sequence: diagnosticCountSchema,
  observedAtUnixMs: diagnosticCountSchema,
};

export type DiagnosticScope = z.infer<typeof diagnosticScopeSchema>;
export type ValuePreview = z.infer<typeof valuePreviewSchema>;
