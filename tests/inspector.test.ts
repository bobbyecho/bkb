import {
  assertInspectorCapture,
  parseInspectorOrigin,
} from '../apps/desktop/src/main/inspector-geometry';
import { inspectorFailureReason } from '../packages/sdk/src/inspector-error';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InspectorGeometry, InspectorProvider, NativeBinding } from '../packages/protocol/src';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { fixtureProject } from './project-harness';
import { createLogger } from '../packages/sdk/src';
import { summarizeInspectorSelection } from '../packages/sdk/src/inspector-values';
import { inspectNativeView } from '../packages/sdk/src/inspector-renderer';
import { inspectorPoint } from '../apps/desktop/src/main/inspector-geometry';
const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
  vi.useRealTimers();
});
const geometry: InspectorGeometry = {
  root: { pageX: 4, pageY: 8, width: 100, height: 200 },
  pixelRatio: 3,
  screen: { width: 200, height: 400 },
};
it('routes inspector commands over the authenticated logger socket and rejects another runtime generation', async () => {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  cleanup.push(await startSdkServer(store));
  let measurements = 0;
  let release: (value: InspectorGeometry) => void = () => undefined;
  const provider: InspectorProvider = {
    enabled: true,
    instanceId: 'inspector',
    measure: () =>
      new Promise((resolve) => {
        measurements++;
        release = resolve;
      }),
    inspect: () => Promise.reject(new Error('not requested')),
    dispose: () => undefined,
  };
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: store.endpoint },
      app: { id: 'com.example.inspector' },
    },
    inspector: provider,
    runtimeMetadata: { engine: 'hermes' },
  });
  cleanup.push(() => {
    logger.disconnect();
    store.inspector.close();
  });
  await expect
    .poll(() => [...store.targets.values()][0]?.inspectorInstanceId)
    .toBe(provider.instanceId);
  const target = [...store.targets.values()][0];
  if (!target) throw new Error('No target');
  const binding: NativeBinding = {
    id: 'binding',
    appId: target.appId,
    deviceId: 'android:device',
    platform: 'android',
    pid: 42,
    identity: 'birth',
    verifiedAt: 1,
  };
  target.binding = binding;
  store.devices = [
    {
      id: binding.deviceId,
      name: 'Android',
      platform: 'android',
      kind: 'physical',
      status: 'connected',
    },
  ];
  const action = {
    scope: {
      workspaceId: project.workspaceId,
      targetId: target.id,
      runtimeInstanceId: target.runtimeInstanceId,
      deviceId: binding.deviceId,
      bindingId: binding.id,
    },
    instanceId: provider.instanceId,
    command: { operation: 'measure' as const },
  };
  const pending = store.inspector.request(action);
  await expect.poll(() => measurements).toBe(1);
  release(geometry);
  await expect(pending).resolves.toEqual(geometry);
  const stale = store.inspector.request(action);
  const rejected = expect(stale).rejects.toThrow('changed');
  await expect.poll(() => measurements).toBe(2);
  target.runtimeInstanceId = 'replacement';
  release(geometry);
  await rejected;
  await expect(store.inspector.request(action)).rejects.toThrow('changed');
});
it('summarizes props without invoking accessors or retaining children and uses validated source metadata', () => {
  let reads = 0;
  const props = {
    token: 'secret',
    value: 0,
    children: { _owner: 'must not cross' },
    __bkbSource: { file: 'App.tsx', line: 4, column: 2 },
  };
  Object.defineProperty(props, 'danger', {
    enumerable: true,
    get() {
      reads++;
      throw new Error('getter');
    },
  });
  const details = { props, source: null };
  const result = summarizeInspectorSelection({
    ...details,
    selectedIndex: 0,
    hierarchy: [{ name: 'App', getInspectorData: () => details }],
    frame: { left: 0, top: 0, width: 10, height: 10 },
  });
  expect(result.source).toEqual(props.__bkbSource);
  expect(result.props).toEqual({ token: 'secret', value: 0, danger: '[accessor omitted]' });
  expect(reads).toBe(0);
  expect(
    summarizeInspectorSelection({
      props: { value: 1 },
      source: null,
      selectedIndex: 0,
      hierarchy: [{ name: 'App', getInspectorData: () => ({ props: {} }) }],
      frame: { left: 0, top: 0, width: 10, height: 10 },
    }),
  ).not.toHaveProperty('source');
  expect(() =>
    summarizeInspectorSelection({ ...details, hierarchy: [{ name: 'App' }], selectedIndex: null }),
  ).toThrow('index');
  expect(() =>
    summarizeInspectorSelection({ ...details, hierarchy: [], selectedIndex: 0 }),
  ).toThrow('hierarchy');
});
describe('source of library UI', () => {
  const frame = { left: 0, top: 0, width: 10, height: 10 };
  const owned = { file: 'src/Sheet.tsx', line: 12, column: 7 };
  const selectionWith = (closestInstance: unknown, extra: object = {}) => ({
    props: {},
    source: null,
    selectedIndex: 0,
    hierarchy: [{ name: 'Modalize', getInspectorData: () => ({ props: {} }) }],
    frame,
    closestInstance,
    ...extra,
  });

  it('falls back to the nearest project element up the owner chain', () => {
    const project = { memoizedProps: { __bkbSource: owned }, _debugOwner: null };
    const library = { memoizedProps: { title: 'x' }, _debugOwner: project };
    expect(summarizeInspectorSelection(selectionWith(library)).source).toEqual(owned);
  });

  it('keeps the selected element source and ignores owners when an index is given', () => {
    const own = { file: 'src/Own.tsx', line: 1, column: 1 };
    const project = { memoizedProps: { __bkbSource: owned }, _debugOwner: null };
    const library = { memoizedProps: {}, _debugOwner: project };
    const withSource = selectionWith(library, { props: { __bkbSource: own } });
    expect(summarizeInspectorSelection(withSource).source).toEqual(own);
    expect(summarizeInspectorSelection(selectionWith(library), 0)).not.toHaveProperty('source');
  });

  it('stays bounded on an owner cycle and never reads accessors', () => {
    let reads = 0;
    const cycle: Record<string, unknown> = { memoizedProps: {} };
    cycle._debugOwner = cycle;
    Object.defineProperty(cycle.memoizedProps, '__bkbSource', {
      get() {
        reads++;
        return owned;
      },
    });
    expect(summarizeInspectorSelection(selectionWith(cycle))).not.toHaveProperty('source');
    expect(reads).toBe(0);
  });

  it('leaves the source absent without a component fiber', () => {
    expect(summarizeInspectorSelection(selectionWith(undefined))).not.toHaveProperty('source');
  });
});
it('uses the legacy native view lookup only when the renderer has no point-inspection adapter', () => {
  let selection: unknown;
  const legacy = {
    getInspectorDataForViewTag: (tag: number) => ({
      hierarchy: [{ name: 'Legacy' }],
      props: { tag },
      selection: 0,
    }),
  };
  const native = {
    findNodeHandle: () => 42,
    UIManager: {
      findSubviewIn: (_tag: unknown, _point: unknown, receive: (...values: number[]) => void) =>
        receive(7, 1, 2, 3, 4),
    },
  };
  inspectNativeView({ renderers: new Map([[1, legacy]]) }, native, {}, 2, 3, (result) => {
    selection = result;
  });
  expect(selection).toMatchObject({
    selectedIndex: 0,
    props: { tag: 7 },
    frame: { left: 1, top: 2, width: 3, height: 4 },
  });
});
it('inspects through the first renderer when React Native registers Fabric and its legacy renderer', () => {
  const calls: number[] = [];
  const renderer = (id: number) => ({
    rendererConfig: {
      getInspectorDataForViewAtPoint: (
        _root: unknown,
        _x: number,
        _y: number,
        receive: (data: unknown) => void,
      ) => {
        calls.push(id);
        receive({ hierarchy: [{ name: 'View' }], selectedIndex: 0 });
      },
    },
  });
  let selection: unknown;
  inspectNativeView(
    {
      renderers: new Map([
        [1, renderer(1)],
        [2, renderer(2)],
      ]),
    },
    {},
    {},
    2,
    3,
    (result) => {
      selection = result;
    },
  );
  expect(calls).toEqual([1]);
  expect(selection).toMatchObject({ selectedIndex: 0 });
  expect(() => inspectNativeView({ renderers: new Map() }, {}, {}, 0, 0, () => undefined)).toThrow(
    'Expected one supported inspector renderer.',
  );
});
it('maps frame pixels through measured content origin, density and root offsets and refuses stale dimensions', () => {
  const frame = {
    sessionId: 'id',
    sequence: 1,
    capturedAt: 1,
    width: 600,
    height: 1200,
    image: '',
  };
  expect(inspectorPoint(frame, geometry, { x: 0, y: 24 }, 0.1, 0.1)).toEqual({ x: 16, y: 24 });
  expect(() => inspectorPoint(frame, geometry, { x: 0, y: 24 }, 0, 0)).toThrow('inside');
  expect(() =>
    inspectorPoint({ ...frame, width: 800 }, geometry, { x: 0, y: 24 }, 0.1, 0.1),
  ).toThrow('dimensions');
});

it('uses only the selected app content bounds and preserves safe errors across package entries', () => {
  const node =
    '<node package="com.example.app" resource-id="android:id/content" bounds="[0,24][600,1200]" />';
  expect(parseInspectorOrigin(node, 'com.example.app')).toEqual({ x: 0, y: 24 });
  expect(() => parseInspectorOrigin(node, 'com.other.app')).toThrow('foreground');
  expect(() => parseInspectorOrigin(node + node, 'com.example.app')).toThrow('foreground');
  const error = new Error('Native inspector method unavailable: measure.');
  Object.defineProperty(error, 'inspectorCode', { value: 'bkb-inspector-unavailable-v1' });
  expect(inspectorFailureReason(error)).toBe(error.message);
  expect(inspectorFailureReason(new Error('private app detail'))).not.toContain(
    'private app detail',
  );
});

it('rejects fixed portrait Simulator captures for a landscape runtime before creating a frame', () => {
  const frame = {
    sessionId: 'id',
    sequence: 1,
    capturedAt: 1,
    width: 600,
    height: 1200,
    image: '',
  };
  const landscape = { ...geometry, screen: { width: 400, height: 200 } };
  expect(() => assertInspectorCapture(frame, landscape, 'ios')).toThrow(
    'optional BKBInspector pod',
  );
  expect(() => assertInspectorCapture(frame, geometry, 'ios')).not.toThrow();
  expect(() =>
    assertInspectorCapture({ ...frame, width: 1200, height: 600 }, landscape, 'ios'),
  ).not.toThrow();
  expect(() =>
    assertInspectorCapture({ ...frame, width: 1200, height: 600 }, landscape, 'android'),
  ).not.toThrow();
});
