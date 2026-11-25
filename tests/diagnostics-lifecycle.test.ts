import { expect, it } from 'vitest';
import tsLegacy from 'typescript-legacy';
import { resolve } from 'node:path';
import {
  diagnosticCancelSchema,
  diagnosticEventSchema,
  getDiagnosticRequestMismatch,
  getDiagnosticEventRejection,
} from '../packages/protocol/src/diagnostics';
import { diagnosticRequest, envelope, runtimeScope } from './diagnostic-fixtures';

it('matches cancellation to the original operation, provider, capture and runtime', () => {
  const request = diagnosticRequest('storage');
  const cancel = diagnosticCancelSchema.parse({
    ...envelope,
    type: 'cancel',
    tool: 'storage',
    scope: runtimeScope,
    operation: request.command.operation,
  });
  expect(getDiagnosticRequestMismatch(request, cancel)).toBeNull();
  expect(
    getDiagnosticRequestMismatch(request, {
      ...cancel,
      provider: { ...cancel.provider, providerInstanceId: 'replaced' },
    }),
  ).toBe('provider-mismatch');
  expect(
    getDiagnosticRequestMismatch(request, {
      ...cancel,
      scope: { ...runtimeScope, kind: 'runtime', runtimeInstanceId: 'reloaded' },
    }),
  ).toBe('scope-mismatch');
});

it('separates the start-request deadline from the lifetime of an active capture', () => {
  const start = diagnosticRequest('images');
  const event = diagnosticEventSchema.parse({
    ...envelope,
    type: 'event',
    tool: 'images',
    scope: runtimeScope,
    eventId: 'load-event',
    sequence: 1,
    observedAtUnixMs: 10000,
    event: {
      kind: 'images.started',
      instanceId: 'image',
      sourceRevision: 1,
      loadId: 'load',
      source: { status: 'available', format: 'text', text: 'https://host/image.png' },
    },
  });
  expect(getDiagnosticEventRejection(start, event, 'active')).toBeNull();
  expect(getDiagnosticEventRejection(start, event, 'stopped')).toBe('capture-stopped');
  expect(getDiagnosticEventRejection(start, { ...event, captureId: 'previous' }, 'active')).toBe(
    'capture-mismatch',
  );
});

it('rejects queued re-render events after the baseline is reset', () => {
  const start = diagnosticRequest('renders');
  const event = diagnosticEventSchema.parse({
    ...envelope,
    type: 'event',
    tool: 'renders',
    scope: runtimeScope,
    eventId: 'unmount',
    sequence: 1,
    observedAtUnixMs: 1100,
    event: { kind: 'renders.unmounted', baselineId: 'baseline', instanceId: 'component' },
  });
  expect(getDiagnosticEventRejection(start, event, 'active')).toBeNull();
  expect(getDiagnosticEventRejection(start, event, 'active', 'new-baseline')).toBe(
    'baseline-mismatch',
  );
});

it('typechecks a read-only provider consumer with TypeScript 3.8 and ES2015 libraries only', () => {
  const filename = resolve('tests/storage-provider-consumer.ts');
  const source = `
    import { ReadOnlyStorageProvider } from '../packages/protocol/src/diagnostics/storage-provider';
    const provider: ReadOnlyStorageProvider = {
      id: 'custom', namespace: 'application',
      listKeys: request => Promise.resolve({keys: [], truncated: false, nextCursor: request.cursor}),
      readValues: keys => Promise.resolve(keys.map(key => ({key, status: 'missing' as const}))),
    };
    provider.readValues(['example']);
  `;
  const options = {
    strict: true,
    noEmit: true,
    types: [],
    target: tsLegacy.ScriptTarget.ES2015,
    moduleResolution: tsLegacy.ModuleResolutionKind.NodeJs,
    lib: ['lib.es2015.d.ts'],
  };
  const host = tsLegacy.createCompilerHost(options);
  const originalRead = host.getSourceFile.bind(host);
  host.getSourceFile = (path, target, onError, create) =>
    path === filename
      ? tsLegacy.createSourceFile(path, source, target, true)
      : originalRead(path, target, onError, create);
  const program = tsLegacy.createProgram([filename], options, host);
  const diagnostics = tsLegacy.getPreEmitDiagnostics(program);
  expect(
    diagnostics.map((diagnostic) =>
      tsLegacy.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
    ),
  ).toEqual([]);
});
