import { afterEach, expect, it, vi } from 'vitest';
import type {
  AgentSnapshot,
  InspectorAction,
  InspectorGeometry,
  InspectorSelection,
  PreviewRequest,
} from '../packages/protocol/src';
import { InspectorService } from '../apps/desktop/src/main/inspector-service';
import type { InspectorNavigation } from '../apps/desktop/src/main/inspector-navigation';
import { fixtureProject, fixtureTarget } from './project-harness';
const cleanup: Array<() => void> = [];
afterEach(() => {
  cleanup.splice(0).forEach((close) => close());
  vi.useRealTimers();
});
function previewScope(
  project: ReturnType<typeof fixtureProject>,
  target: ReturnType<typeof fixtureTarget>,
  binding: { id: string; deviceId: string },
): PreviewRequest {
  return {
    workspaceId: project.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    deviceId: binding.deviceId,
    bindingId: binding.id,
  };
}
function setup(navigation?: InspectorNavigation) {
  const project = fixtureProject();
  const binding = {
    id: 'binding',
    deviceId: 'android:device',
    platform: 'android' as const,
    appId: 'com.example.app',
    pid: 42,
    identity: 'birth',
    verifiedAt: 1,
  };
  const target = {
    ...fixtureTarget(),
    appId: binding.appId,
    binding,
    inspectorInstanceId: 'provider',
  };
  const snapshot: AgentSnapshot = {
    protocolVersion: 1,
    status: 'ready',
    endpoint: '',
    projects: [project],
    targets: [target],
    devices: [
      {
        id: binding.deviceId,
        name: 'Android',
        kind: 'physical',
        platform: 'android',
        status: 'connected',
      },
    ],
    events: [],
    notices: [],
    droppedEvents: 0,
  };
  const scope = previewScope(project, target, binding);
  const geometry: InspectorGeometry = {
    root: { pageX: 0, pageY: 0, width: 100, height: 100 },
    pixelRatio: 1,
    screen: { width: 100, height: 100 },
  };
  const selection: InspectorSelection = {
    hierarchy: [{ name: 'App' }],
    selectedIndex: 0,
    props: {},
    frame: { left: 0, top: 0, width: 100, height: 100 },
  };
  const command = vi.fn((action: InspectorAction) =>
    Promise.resolve(action.command.operation === 'measure' ? geometry : selection),
  );
  const preview = previewCapture();
  const origin = vi.fn(() => Promise.resolve({ x: 0, y: 0 }));
  const service = new InspectorService(
    () => Promise.resolve(snapshot),
    command,
    preview,
    origin,
    () => Promise.resolve(true),
    navigation,
  );
  cleanup.push(() => service.close());
  return {
    service,
    snapshot,
    target,
    project,
    scope,
    geometry,
    selection,
    command,
    preview,
    origin,
  };
}
function previewCapture() {
  return {
    start: vi.fn(() => Promise.resolve('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa')),
    stop: vi.fn(),
    frame: vi.fn(() =>
      Promise.resolve({
        sessionId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
        sequence: 1,
        width: 100,
        height: 100,
        capturedAt: Date.now(),
        image: 'data:image/png;base64,test',
      }),
    ),
  };
}

it('refuses stale frame handles, changed geometry and cross-workspace registrations', async () => {
  const test = setup();
  const frame = await test.service.prepare(test.scope);
  await expect(test.service.select({ id: frame.id, x: 0.5, y: 0.5 })).resolves.toMatchObject({
    hierarchy: [{ name: 'App' }],
  });
  test.geometry.rootId = 'replacement-root';
  await expect(test.service.select({ id: frame.id, x: 0.5, y: 0.5 })).rejects.toThrow('geometry');
  delete test.geometry.rootId;
  test.geometry.root.width = 90;
  await expect(test.service.select({ id: frame.id, x: 0.5, y: 0.5 })).rejects.toThrow('geometry');
  test.geometry.root.width = 100;
  test.project.root = '/other-project';
  await expect(test.service.select({ id: frame.id, x: 0.5, y: 0.5 })).rejects.toThrow(
    'registration',
  );
  test.service.close();
  await expect(test.service.select({ id: frame.id, x: 0.5, y: 0.5 })).rejects.toThrow('expired');
});
it('expires retained inspection frames and rejects a renderer result outside the selected point', async () => {
  vi.useFakeTimers();
  const test = setup();
  const frame = await test.service.prepare(test.scope);
  test.selection.frame = { left: 0, top: 0, width: 10, height: 10 };
  await expect(test.service.select({ id: frame.id, x: 0.5, y: 0.5 })).rejects.toThrow('outside');
  await vi.advanceTimersByTimeAsync(15001);
  await expect(test.service.select({ id: frame.id, x: 0.5, y: 0.5 })).rejects.toThrow('expired');
});
it('cancels pending preparation before any capture starts when its owner leaves', async () => {
  const test = setup();
  let release: (origin: { x: number; y: number }) => void = () => undefined;
  test.origin.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const pending = test.service.prepare(test.scope);
  const rejected = expect(pending).rejects.toThrow('cancelled');
  await expect.poll(() => test.origin.mock.calls.length).toBe(1);
  test.service.close();
  release({ x: 0, y: 0 });
  await rejected;
  expect(test.preview.start).not.toHaveBeenCalled();
});

it('opens a live click with one inspect command and re-checks the process only when stale', async () => {
  vi.useFakeTimers();
  const openSelection = vi.fn(() => Promise.resolve());
  const navigation = { openSelection, clear: vi.fn() } as unknown as InspectorNavigation;
  const test = setup(navigation);
  const live = await test.service.startLive(test.scope);
  const operations = (): string[] =>
    test.command.mock.calls.map(([action]) => action.command.operation);
  expect(operations()).toEqual(['measure']);
  await test.service.openAt({ id: live.id, x: 0.5, y: 0.5 });
  expect(operations()).toEqual(['measure', 'inspect']);
  expect(openSelection).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(4000);
  await test.service.openAt({ id: live.id, x: 0.5, y: 0.5 });
  expect(operations()).toEqual(['measure', 'inspect', 'measure', 'inspect']);
  test.geometry.root.width = 90;
  await vi.advanceTimersByTimeAsync(4000);
  await expect(test.service.openAt({ id: live.id, x: 0.5, y: 0.5 })).rejects.toThrow('changed');
});
