import { expect, it } from 'vitest';
import { MAX_FRAME_BYTES } from '../packages/protocol/src/wire';
import {
  parseDiagnosticFrame,
  diagnosticCapabilitySchema,
  diagnosticCommandSchema,
  diagnosticEventSchema,
  valuePreviewSchema,
} from '../packages/protocol/src/diagnostics';
import { diagnosticRequest, diagnosticReply, envelope, runtimeScope } from './diagnostic-fixtures';

it.each(['assets', 'images', 'storage', 'renders'] as const)(
  'round-trips a bounded %s command/reply without changing SDK protocol',
  (tool) => {
    const request = diagnosticRequest(tool);
    expect(parseDiagnosticFrame(JSON.stringify(request))).toEqual(request);
    const reply = diagnosticReply(request);
    expect(parseDiagnosticFrame(JSON.stringify(reply))).toEqual(reply);
  },
);

it('rejects unknown versions, scopes, operations and fields', () => {
  const request = diagnosticRequest('storage');
  for (const invalid of [
    { ...request, diagnosticsVersion: 2 },
    { ...request, scope: { ...runtimeScope, runtimeInstanceId: '' } },
    { ...request, command: { operation: 'storage.delete', keyId: 'requested-key' } },
    { ...request, command: { operation: 'storage.read-values', keyIds: ['one', 'one'] } },
    { ...request, shell: 'unexpected' },
  ])
    expect(diagnosticCommandSchema.safeParse(invalid).success).toBe(false);
});

it('bounds UTF-8 bytes and nesting before message validation', () => {
  const oversized = JSON.stringify({ text: '界'.repeat(Math.floor(MAX_FRAME_BYTES / 3)) });
  expect(oversized.length).toBeLessThan(MAX_FRAME_BYTES);
  expect(() => parseDiagnosticFrame(oversized)).toThrow('UTF-8');
  expect(() => parseDiagnosticFrame('['.repeat(33) + '0' + ']'.repeat(33))).toThrow('nesting');
  expect(
    valuePreviewSchema.safeParse({ status: 'available', format: 'text', text: '界'.repeat(3000) })
      .success,
  ).toBe(false);
  expect(valuePreviewSchema.parse({ status: 'available', format: 'text', text: '' })).toEqual({
    status: 'available',
    format: 'text',
    text: '',
  });
  expect(valuePreviewSchema.safeParse({ status: 'redacted', text: 'secret' }).success).toBe(false);
  expect(
    valuePreviewSchema.safeParse({ status: 'unavailable', text: 'secret', reason: 'hidden' })
      .success,
  ).toBe(false);
});

it('requires truthful capability coverage and keeps unknown distinct from unsupported', () => {
  const report = {
    type: 'capability',
    diagnosticsVersion: 1,
    tool: 'storage',
    scope: runtimeScope,
    provider: envelope.provider,
    observedAtUnixMs: 1000,
    coverage: [],
    availability: {
      status: 'unavailable',
      cause: 'not-negotiated',
      reason: 'No provider registration.',
    },
  };
  expect(diagnosticCapabilitySchema.parse(report).availability.status).toBe('unavailable');
  expect(
    diagnosticCapabilitySchema.safeParse({ ...report, coverage: ['read-values'] }).success,
  ).toBe(false);
  expect(
    diagnosticCapabilitySchema.safeParse({
      ...report,
      availability: { status: 'available', reason: 'Ready' },
    }).success,
  ).toBe(false);
  expect(
    diagnosticCapabilitySchema.safeParse({ ...report, coverage: ['cpu-sampling'] }).success,
  ).toBe(false);
});

it('requires bounded paging and a finite request lifetime', () => {
  const request = diagnosticRequest('storage');
  for (const limit of [0, 101, Number.POSITIVE_INFINITY]) {
    expect(
      diagnosticCommandSchema.safeParse({
        ...request,
        command: { operation: 'storage.list-keys', limit },
      }).success,
    ).toBe(false);
  }
  expect(diagnosticCommandSchema.safeParse({ ...request, expiresAtUnixMs: 1000 }).success).toBe(
    false,
  );
  expect(diagnosticCommandSchema.safeParse({ ...request, expiresAtUnixMs: 61001 }).success).toBe(
    false,
  );
});

it('accepts count/change diagnostics but rejects render-duration and unbound overlay fields', () => {
  const event = {
    ...envelope,
    type: 'event',
    tool: 'renders',
    scope: runtimeScope,
    eventId: 'render-event',
    sequence: 1,
    observedAtUnixMs: 1100,
    event: {
      kind: 'renders.committed',
      baselineId: 'baseline',
      instanceId: 'component',
      displayName: 'Row',
      phase: 'update',
      renderCount: 1,
      mountCount: 0,
      causes: [{ kind: 'unknown', reason: 'Hook values unavailable.' }],
      changes: [],
      truncated: false,
    },
  };
  expect(diagnosticEventSchema.parse(event)).toEqual(event);
  expect(
    diagnosticEventSchema.safeParse({ ...event, event: { ...event.event, actualDurationMs: 2 } })
      .success,
  ).toBe(false);
  const request = diagnosticRequest('renders');
  expect(
    diagnosticCommandSchema.safeParse({
      ...request,
      command: {
        operation: 'renders.start',
        baselineId: 'baseline',
        overlay: { mode: 'flash', holdMs: 100 },
      },
    }).success,
  ).toBe(false);
});
