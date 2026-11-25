import { afterEach, expect, it, vi } from 'vitest';
import { ImageRegistry } from '../packages/agent/src/images/registry';
import { imageTarget, rnImageProvider } from './images-harness';
import type { DiagnosticCommand } from '../packages/protocol/src/diagnostics/messages';
import { diagnosticCommandSchema } from '../packages/protocol/src/diagnostics/messages';

const registries: ImageRegistry[] = [];
afterEach(() => {
  registries.splice(0).forEach((registry) => registry.close());
  vi.useRealTimers();
});
function harness() {
  const registry = new ImageRegistry();
  registries.push(registry);
  let request: DiagnosticCommand;
  registry.register(imageTarget(), [rnImageProvider], (input) => {
    const parsed = diagnosticCommandSchema.safeParse(input);
    if (parsed.success) request = parsed.data;
  });
  const selection = {
    targetId: imageTarget().id,
    providerInstanceId: rnImageProvider.providerInstanceId,
  };
  return {
    registry,
    selection,
    start: () => {
      registry.action({ ...selection, action: 'start' });
      return request;
    },
  };
}
function acknowledgement(request: DiagnosticCommand) {
  return {
    diagnosticsVersion: 1,
    type: 'reply',
    tool: 'images',
    scope: request.scope,
    provider: request.provider,
    requestId: request.requestId,
    captureId: request.captureId,
    operation: request.command.operation,
    outcome: { status: 'ok', result: { kind: 'acknowledged' } },
  };
}
function started(request: DiagnosticCommand, sequence = 0) {
  return {
    diagnosticsVersion: 1,
    type: 'event',
    tool: 'images',
    scope: request.scope,
    provider: request.provider,
    requestId: request.requestId,
    captureId: request.captureId,
    eventId: 'event-' + sequence,
    sequence,
    observedAtUnixMs: 1,
    event: {
      kind: 'images.started',
      instanceId: 'instance',
      sourceRevision: sequence,
      loadId: 'load-' + sequence,
      source: { status: 'available', format: 'text', text: 'https://host/a?token=secret' },
    },
  };
}
it('requires acknowledgement and rejects wrong target/provider/capture/replay and stopped events', () => {
  const { registry, selection, start } = harness();
  const request = start();
  expect(registry.receive(selection.targetId, started(request))).toBe(false);
  expect(registry.receive('other-runtime', acknowledgement(request))).toBe(false);
  expect(registry.receive(selection.targetId, acknowledgement(request))).toBe(true);
  expect(registry.receive(selection.targetId, acknowledgement(request))).toBe(false);
  expect(
    registry.receive(selection.targetId, { ...started(request), captureId: 'old-capture' }),
  ).toBe(false);
  expect(registry.receive(selection.targetId, started(request))).toBe(true);
  expect(registry.receive(selection.targetId, started(request))).toBe(false);
  expect(registry.snapshot()[0]?.loads[0]?.source).toBe('https://host/a?token=secret');
  registry.action({ ...selection, action: 'stop' });
  expect(registry.receive(selection.targetId, started(request, 1))).toBe(false);
  expect(registry.snapshot()[0]?.loads[0]?.outcome).toBe('incomplete');
});
it('bounds retained loads and invalidates pending capture on runtime replacement/removal', () => {
  const { registry, selection, start } = harness();
  const request = start();
  registry.receive(selection.targetId, acknowledgement(request));
  for (let sequence = 0; sequence < 1005; sequence++)
    registry.receive(selection.targetId, started(request, sequence));
  expect(registry.snapshot()[0]?.loads).toHaveLength(1000);
  expect(registry.snapshot()[0]?.dropped).toBe(5);
  registry.disconnect(selection.targetId);
  expect(registry.snapshot()[0]?.loads.every((load) => load.outcome !== 'loading')).toBe(true);
  registry.register(imageTarget(), [rnImageProvider], () => undefined);
  expect(registry.receive(selection.targetId, started(request, 206))).toBe(false);
  registry.removeWorkspace('workspace');
  expect(registry.snapshot()).toEqual([]);
});
it('expires acknowledgement deadlines and allows stop while a start is pending', () => {
  vi.useFakeTimers();
  const { registry, selection, start } = harness();
  const first = start();
  registry.action({ ...selection, action: 'stop' });
  expect(registry.receive(selection.targetId, acknowledgement(first))).toBe(false);
  vi.advanceTimersByTime(5001);
  expect(registry.snapshot()[0]?.status).toBe('error');
  expect(registry.receive(selection.targetId, acknowledgement(first))).toBe(false);
});

it('reports sequence gaps and never evicts a running capture to admit another provider', () => {
  const { registry, selection, start } = harness();
  const request = start();
  registry.receive(selection.targetId, acknowledgement(request));
  registry.receive(selection.targetId, started(request));
  registry.receive(selection.targetId, started(request, 3));
  expect(registry.snapshot()[0]?.droppedEvents).toBe(2);
  expect(registry.snapshot()[0]?.loads[0]?.reason).toBe('Image diagnostic events were dropped');
  for (let index = 0; index < 15; index++) {
    const target = imageTarget('workspace', 'other-' + index);
    const provider = { ...rnImageProvider, providerInstanceId: 'other-' + index };
    registry.register(target, [provider], () => undefined);
    registry.action({
      targetId: target.id,
      providerInstanceId: provider.providerInstanceId,
      action: 'start',
    });
  }
  expect(() =>
    registry.register(imageTarget('workspace', 'overflow'), [rnImageProvider], () => undefined),
  ).toThrow('capacity');
  expect(registry.snapshot()).toHaveLength(16);
  expect(registry.snapshot()[0]?.status).toBe('active');
});
