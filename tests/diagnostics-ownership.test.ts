import { expect, it } from 'vitest';
import {
  diagnosticCommandSchema,
  diagnosticReplySchema,
  getDiagnosticReplyRejection,
  diagnosticScopeKey,
  assetsSummarySchema,
  canCompareAssetMeasurements,
  imageEventSchema,
} from '../packages/protocol/src/diagnostics';
import {
  artifactScope,
  diagnosticRequest,
  diagnosticReply,
  measurement,
  runtimeScope,
} from './diagnostic-fixtures';

it.each(['assets', 'images', 'storage', 'renders'] as const)(
  'accepts a matching pending %s result',
  (tool) => {
    const request = diagnosticRequest(tool);
    expect(
      getDiagnosticReplyRejection(request, diagnosticReply(request), 'pending', 1500),
    ).toBeNull();
  },
);

it.each(['cancelled', 'settled'] as const)('discards replies once a request is %s', (state) => {
  const request = diagnosticRequest('storage');
  expect(getDiagnosticReplyRejection(request, diagnosticReply(request), state, 1500)).toBe(
    'request-not-pending',
  );
});

it('rejects expired requests at their deadline and invalid clock values', () => {
  const request = diagnosticRequest('storage');
  const reply = diagnosticReply(request);
  expect(getDiagnosticReplyRejection(request, reply, 'pending', 2000)).toBe('expired');
  expect(getDiagnosticReplyRejection(request, reply, 'pending', Number.NaN)).toBe('invalid-clock');
  expect(getDiagnosticReplyRejection(request, reply, 'pending', 999)).toBe('invalid-clock');
});

it('cannot relabel results across workspace, runtime, provider, capture or request changes', () => {
  const request = diagnosticRequest('storage');
  const reply = diagnosticReply(request);
  const cases = [
    {
      replacement: { scope: { ...runtimeScope, workspaceId: 'another-worktree' } },
      reason: 'scope-mismatch',
    },
    {
      replacement: { scope: { ...runtimeScope, runtimeInstanceId: 'generation-2' } },
      reason: 'scope-mismatch',
    },
    {
      replacement: { provider: { ...reply.provider, providerInstanceId: 'disposed-provider' } },
      reason: 'provider-mismatch',
    },
    { replacement: { captureId: 'previous-capture' }, reason: 'capture-mismatch' },
    { replacement: { requestId: 'another-request' }, reason: 'request-mismatch' },
    { replacement: { operation: 'storage.list-keys' }, reason: 'operation-mismatch' },
  ];
  for (const { replacement, reason } of cases) {
    const stale = diagnosticReplySchema.parse({ ...reply, ...replacement });
    expect(getDiagnosticReplyRejection(request, stale, 'pending', 1500)).toBe(reason);
  }
});

it('rejects unrequested/duplicate keys and incomplete reads without a truncation marker', () => {
  const request = diagnosticRequest('storage');
  const reply = diagnosticReply(request);
  const outcomes = [
    {
      kind: 'storage.values',
      values: [{ keyId: 'unrequested-key', status: 'missing' }],
      truncated: false,
    },
    {
      kind: 'storage.values',
      values: Array(2).fill({ keyId: 'requested-key', status: 'missing' }),
      truncated: false,
    },
    { kind: 'storage.values', values: [], truncated: false },
    { kind: 'storage.keys', namespace: 'default', keys: [], truncated: false },
  ];
  for (const result of outcomes) {
    const invalid = diagnosticReplySchema.parse({ ...reply, outcome: { status: 'ok', result } });
    expect(getDiagnosticReplyRejection(request, invalid, 'pending', 1500)).toBe('result-mismatch');
  }
});

it('keeps artifact ownership independent from devices and rejects cross-worktree comparisons', () => {
  const request = diagnosticRequest('assets');
  expect('deviceId' in request.scope).toBe(false);
  expect(diagnosticScopeKey(request.scope)).not.toBe(
    diagnosticScopeKey({ ...artifactScope, buildId: 'rebuilt' } as typeof request.scope),
  );
  expect(
    diagnosticCommandSchema.safeParse({
      ...request,
      command: {
        operation: 'assets.compare',
        baseline: { ...artifactScope, workspaceId: 'other-worktree' },
      },
    }).success,
  ).toBe(false);
  const reply = diagnosticReplySchema.parse({
    ...diagnosticReply(request),
    scope: { ...artifactScope, sha256: 'b'.repeat(64) },
  });
  expect(getDiagnosticReplyRejection(request, reply, 'pending', 1500)).toBe('scope-mismatch');
});

it('does not treat compressed totals or Hermes bytes as generated JS module attribution', () => {
  const summary = {
    kind: 'assets.summary',
    measurement,
    bundleBytes: 100,
    attribution: 'approximate-generated-ranges',
    unattributedBytes: 10,
  };
  expect(assetsSummarySchema.parse(summary).unattributedBytes).toBe(10);
  expect(assetsSummarySchema.safeParse({ ...summary, unattributedBytes: 101 }).success).toBe(false);
  expect(
    assetsSummarySchema.safeParse({
      ...summary,
      measurement: { ...measurement, basis: 'gzip-bytes' },
    }).success,
  ).toBe(false);
  expect(
    assetsSummarySchema.safeParse({
      ...summary,
      measurement: { ...measurement, format: 'hermes-bytecode' },
    }).success,
  ).toBe(false);
  const basis = assetsSummarySchema.parse(summary).measurement;
  expect(canCompareAssetMeasurements(basis, { ...basis, platform: 'ios' })).toBe(false);
  expect(canCompareAssetMeasurements(basis, { ...basis, basis: 'gzip-bytes' })).toBe(false);
});

it('requires image load identity and preserves unknown metadata as absent', () => {
  const finished = imageEventSchema.parse({
    kind: 'images.finished',
    instanceId: 'image',
    sourceRevision: 2,
    loadId: 'load',
    outcome: 'incomplete',
    reason: 'Unmounted before completion.',
  });
  expect('encodedBytes' in finished).toBe(false);
  expect('durationMs' in finished).toBe(false);
  expect(
    imageEventSchema.safeParse({
      kind: 'images.progress',
      instanceId: 'image',
      sourceRevision: 2,
      loadId: 'load',
      loadedBytes: 11,
      totalBytes: 10,
    }).success,
  ).toBe(false);
  expect(
    imageEventSchema.safeParse({
      kind: 'images.finished',
      instanceId: 'image',
      sourceRevision: 2,
      outcome: 'succeeded',
    }).success,
  ).toBe(false);
});
