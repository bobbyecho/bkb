import { z } from 'zod';
import {
  artifactScopeSchema,
  runtimeScopeSchema,
  diagnosticEnvelopeShape,
  diagnosticReasonSchema,
  diagnosticCountSchema,
} from './common';

const availabilitySchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('available'), reason: diagnosticReasonSchema }),
  z.strictObject({ status: z.literal('limited'), reason: diagnosticReasonSchema }),
  z.strictObject({
    status: z.literal('unavailable'),
    cause: z.enum(['not-negotiated', 'unsupported', 'disconnected', 'permission-denied', 'error']),
    reason: diagnosticReasonSchema,
  }),
]);
const capabilityShape = {
  diagnosticsVersion: diagnosticEnvelopeShape.diagnosticsVersion,
  provider: diagnosticEnvelopeShape.provider,
  type: z.literal('capability'),
  observedAtUnixMs: diagnosticCountSchema,
  availability: availabilitySchema,
};
export const diagnosticCapabilitySchema = z
  .discriminatedUnion('tool', [
    z.strictObject({
      ...capabilityShape,
      tool: z.literal('assets'),
      scope: artifactScopeSchema,
      coverage: z
        .array(z.enum(['bundle-bytes', 'module-attribution', 'asset-inventory', 'comparison']))
        .max(16),
    }),
    z.strictObject({
      ...capabilityShape,
      tool: z.literal('images'),
      scope: runtimeScopeSchema,
      coverage: z
        .array(
          z.enum([
            'lifecycle',
            'dimensions',
            'progress',
            'encoded-bytes',
            'cache',
            'prefetch',
            'cancellation',
          ]),
        )
        .max(16),
    }),
    z.strictObject({
      ...capabilityShape,
      tool: z.literal('storage'),
      scope: runtimeScopeSchema,
      coverage: z
        .array(
          z.enum([
            'list-keys',
            'read-values',
            'native-pagination',
            'consistent-revision',
            'cancellation',
          ]),
        )
        .max(16),
    }),
    z.strictObject({
      ...capabilityShape,
      tool: z.literal('renders'),
      scope: runtimeScopeSchema,
      coverage: z
        .array(
          z.enum([
            'committed-renders',
            'props',
            'state',
            'hooks',
            'context',
            'source',
            'native-overlay',
          ]),
        )
        .max(16),
    }),
  ])
  .refine((report) => {
    if (new Set(report.coverage).size !== report.coverage.length) return false;
    return report.availability.status === 'unavailable'
      ? report.coverage.length === 0
      : report.coverage.length > 0;
  }, 'Coverage must be distinct, empty when unavailable, and nonempty otherwise');

export type DiagnosticCapability = z.infer<typeof diagnosticCapabilitySchema>;
