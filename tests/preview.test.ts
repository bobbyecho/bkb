import { afterEach, expect, it, vi } from 'vitest';
import type { NativeBinding, PreviewRequest } from '../packages/protocol/src';
import { SessionStore } from '../packages/agent/src/store';
import { PreviewService } from '../apps/desktop/src/main/preview-service';
import { captureCommand, pngScreen } from '../apps/desktop/src/main/preview-capture';
import { fixtureProject, fixtureTarget } from './project-harness';
const cleanup: Array<() => void> = [];
afterEach(() => {
  cleanup.splice(0).forEach((close) => close());
  vi.useRealTimers();
});
function setup() {
  const store = new SessionStore();
  const project = fixtureProject();
  const binding: NativeBinding = {
    id: 'binding',
    deviceId: 'android:emulator-5554',
    appId: 'com.example.app',
    platform: 'android',
    pid: 42,
    identity: 'boot:uid:birth',
    verifiedAt: 1,
  };
  const target = { ...fixtureTarget(), appId: binding.appId, binding };
  store.projects.set(project.workspaceId, project);
  store.targets.set(target.id, target);
  store.devices = [
    {
      id: binding.deviceId,
      name: 'Android',
      platform: 'android',
      kind: 'emulator',
      status: 'connected',
    },
  ];
  const request: PreviewRequest = {
    workspaceId: project.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    deviceId: binding.deviceId,
    bindingId: binding.id,
  };
  return { store, project, target, binding, request };
}
function platform() {
  return {
    capture: vi.fn(() =>
      Promise.resolve({
        width: 1080,
        height: 2400,
        image: 'data:image/png;base64,test',
      }),
    ),
    valid: vi.fn(() => Promise.resolve(true)),
  };
}
it('uses explicit serials for physical Android and UDIDs for Simulator and rejects unsafe identifiers', () => {
  const android = {
    id: 'android:USB-device',
    name: 'Phone',
    platform: 'android' as const,
    kind: 'physical' as const,
    status: 'connected' as const,
  };
  expect(captureCommand(android)).toEqual({
    command: 'adb',
    args: ['-s', 'USB-device', 'exec-out', 'screencap', '-p'],
  });
  expect(() => captureCommand({ ...android, id: 'android:-s other' })).toThrow();
  expect(() => captureCommand({ ...android, platform: 'ios', id: 'ios:device' })).toThrow(
    'Only Android',
  );
  expect(
    captureCommand({
      ...android,
      platform: 'ios',
      kind: 'simulator',
      id: 'ios:AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE',
    }).args,
  ).toEqual([
    'simctl',
    'io',
    'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE',
    'screenshot',
    '--type=png',
    '-',
  ]);
});
it('rejects invalid PNG output and unreasonable frame dimensions', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  );
  expect(pngScreen(png)).toMatchObject({ width: 1, height: 1 });
  expect(() => pngScreen(Buffer.from('permission denied'))).toThrow('PNG');
  png.writeUInt32BE(10000, 16);
  expect(() => pngScreen(png)).toThrow('dimensions');
});
it('rejects cross-workspace, unauthorized and replaced-runtime capture before invoking tooling', async () => {
  const test = setup();
  const tools = platform();
  const preview = new PreviewService(
    () => Promise.resolve({ ...test.store.snapshot(), targets: [...test.store.targets.values()] }),
    tools,
  );
  cleanup.push(() => preview.close());
  await expect(preview.start({ ...test.request, workspaceId: 'other' })).rejects.toThrow(
    'verified',
  );
  const id = await preview.start(test.request);
  test.target.runtimeInstanceId = 'replacement';
  await expect(preview.frame(id)).rejects.toThrow('verified');
  const device = test.store.devices[0];
  if (!device) throw new Error('Missing device');
  test.store.devices[0] = { ...device, status: 'unauthorized' };
  await expect(preview.start(test.request)).rejects.toThrow('verified');
  expect(tools.capture).not.toHaveBeenCalled();
});
it('does not overlap frames and aborts capture on stop without disturbing a replacement session', async () => {
  const test = setup();
  let captured = (): void => {};
  let signal: AbortSignal | undefined;
  const arrived = new Promise<void>((resolve) => {
    captured = resolve;
  });
  let release = (): void => {};
  const tools = {
    valid: () => Promise.resolve(true),
    capture: async (_device: unknown, abort: AbortSignal) => {
      signal = abort;
      captured();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return { width: 1, height: 1, image: 'data:image/png;base64,test' };
    },
  };
  const preview = new PreviewService(
    () => Promise.resolve({ ...test.store.snapshot(), targets: [...test.store.targets.values()] }),
    tools,
  );
  cleanup.push(() => preview.close());
  const id = await preview.start(test.request);
  const pending = preview.frame(id);
  const rejected = expect(pending).rejects.toThrow();
  await arrived;
  await expect(preview.frame(id)).rejects.toThrow('already pending');
  preview.stop(id);
  expect(signal?.aborted).toBe(true);
  const replacement = await preview.start(test.request);
  preview.stop(id);
  await expect(preview.frame(replacement)).rejects.toThrow('already pending');
  release();
  await rejected;
  await expect(preview.frame(id)).rejects.toThrow('stopped');
  expect(replacement).not.toBe(id);
});
it('discards a captured frame when registration changes and expires abandoned sessions', async () => {
  vi.useFakeTimers();
  const test = setup();
  const tools = platform();
  tools.capture.mockImplementation(() => {
    test.project.token = 'replaced';
    return Promise.resolve({ width: 1, height: 1, image: 'data:image/png;base64,test' });
  });
  const preview = new PreviewService(
    () => Promise.resolve({ ...test.store.snapshot(), targets: [...test.store.targets.values()] }),
    tools,
  );
  cleanup.push(() => preview.close());
  const id = await preview.start(test.request);
  await expect(preview.frame(id)).rejects.toThrow('changed');
  const next = await preview.start(test.request);
  await vi.advanceTimersByTimeAsync(15001);
  await expect(preview.frame(next)).rejects.toThrow('stopped');
});
