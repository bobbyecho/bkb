import { z } from 'zod';
import {
  artifactScopeSchema,
  runtimeScopeSchema,
  diagnosticScopeSchema,
  diagnosticEnvelopeShape,
  diagnosticEventShape,
  diagnosticIdSchema,
  diagnosticCountSchema,
  diagnosticReasonSchema,
  MAX_DIAGNOSTIC_REQUEST_MS,
} from './common';
import { assetsCommandSchema, assetsResultSchema } from './assets';
import { imagesCommandSchema, imageEventSchema } from './images';
import { storageCommandSchema, storageResultSchema } from './storage';
import { rendersCommandSchema, renderEventSchema } from './renders';

const toolSchema = z.enum(['assets', 'images', 'storage', 'renders']);
const commandShape = {
  ...diagnosticEnvelopeShape,
  type: z.literal('command'),
  issuedAtUnixMs: diagnosticCountSchema,
  expiresAtUnixMs: diagnosticCountSchema,
};
export const diagnosticCommandSchema = z
  .discriminatedUnion('tool', [
    z.strictObject({
      ...commandShape,
      tool: z.literal('assets'),
      scope: artifactScopeSchema,
      command: assetsCommandSchema,
    }),
    z.strictObject({
      ...commandShape,
      tool: z.literal('images'),
      scope: runtimeScopeSchema,
      command: imagesCommandSchema,
    }),
    z.strictObject({
      ...commandShape,
      tool: z.literal('storage'),
      scope: runtimeScopeSchema,
      command: storageCommandSchema,
    }),
    z.strictObject({
      ...commandShape,
      tool: z.literal('renders'),
      scope: runtimeScopeSchema,
      command: rendersCommandSchema,
    }),
  ])
  .refine(
    (request) =>
      request.expiresAtUnixMs > request.issuedAtUnixMs &&
      request.expiresAtUnixMs - request.issuedAtUnixMs <= MAX_DIAGNOSTIC_REQUEST_MS,
    'Request lifetime must be within 60 seconds',
  )
  .refine((request) => {
    if (request.command.operation !== 'assets.compare') return true;
    return (
      request.scope.projectId === request.command.baseline.projectId &&
      request.scope.workspaceId === request.command.baseline.workspaceId
    );
  }, 'Comparison artifacts must belong to the same workspace');
const failureSchema = z.strictObject({
  status: z.literal('error'),
  code: z.enum([
    'unsupported',
    'unbound',
    'stale',
    'permission-denied',
    'limit-exceeded',
    'invalid-artifact',
    'provider-failed',
  ]),
  reason: diagnosticReasonSchema,
});
const cancelledSchema = z.strictObject({ status: z.literal('cancelled') });
const acknowledgementSchema = z.strictObject({ kind: z.literal('acknowledged') });
const replyShape = {
  ...diagnosticEnvelopeShape,
  type: z.literal('reply'),
  operation: diagnosticIdSchema,
};

export const diagnosticReplySchema = z.discriminatedUnion('tool', [
  z.strictObject({
    ...replyShape,
    tool: z.literal('assets'),
    scope: artifactScopeSchema,
    outcome: z.union([
      z.strictObject({ status: z.literal('ok'), result: assetsResultSchema }),
      failureSchema,
      cancelledSchema,
    ]),
  }),
  z.strictObject({
    ...replyShape,
    tool: z.literal('images'),
    scope: runtimeScopeSchema,
    outcome: z.union([
      z.strictObject({ status: z.literal('ok'), result: acknowledgementSchema }),
      failureSchema,
      cancelledSchema,
    ]),
  }),
  z.strictObject({
    ...replyShape,
    tool: z.literal('storage'),
    scope: runtimeScopeSchema,
    outcome: z.union([
      z.strictObject({ status: z.literal('ok'), result: storageResultSchema }),
      failureSchema,
      cancelledSchema,
    ]),
  }),
  z.strictObject({
    ...replyShape,
    tool: z.literal('renders'),
    scope: runtimeScopeSchema,
    outcome: z.union([
      z.strictObject({ status: z.literal('ok'), result: acknowledgementSchema }),
      failureSchema,
      cancelledSchema,
    ]),
  }),
]);
export const diagnosticCancelSchema = z
  .strictObject({
    ...replyShape,
    type: z.literal('cancel'),
    tool: toolSchema,
    scope: diagnosticScopeSchema,
  })
  .refine(
    (message) => (message.tool === 'assets') === (message.scope.kind === 'artifact'),
    'Tool and scope do not match',
  );

const eventShape = {
  ...diagnosticEnvelopeShape,
  ...diagnosticEventShape,
  type: z.literal('event'),
  scope: runtimeScopeSchema,
};
export const diagnosticEventSchema = z.discriminatedUnion('tool', [
  z.strictObject({ ...eventShape, tool: z.literal('images'), event: imageEventSchema }),
  z.strictObject({ ...eventShape, tool: z.literal('renders'), event: renderEventSchema }),
]);

export type DiagnosticCommand = z.infer<typeof diagnosticCommandSchema>;
export type DiagnosticReply = z.infer<typeof diagnosticReplySchema>;
export type DiagnosticCancel = z.infer<typeof diagnosticCancelSchema>;
export type DiagnosticEvent = z.infer<typeof diagnosticEventSchema>;
