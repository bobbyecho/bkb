import assert from 'node:assert/strict';
import { expect, it, vi } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { NativeService } from '../packages/agent/src/native/service';
import { androidProcess, androidValid } from '../packages/agent/src/native/android';
import { handleNativeBinding } from '../packages/sdk/src/native-binding';
import { fixtureProject, fixtureTarget } from './project-harness';
import type { NativeBinding } from '../packages/protocol/src';
const binding: NativeBinding = {
  id: 'proof',
  deviceId: 'android:device',
  platform: 'android',
  appId: 'com.example.app',
  pid: 42,
  identity: 'boot:100:17',
  verifiedAt: 1,
};
function setup() {
  const store = new SessionStore();
  const project = fixtureProject();
  const target = { ...fixtureTarget(), appId: binding.appId };
  store.projects.set(project.workspaceId, project);
  store.targets.set(target.id, target);
  store.devices = [
    {
      id: binding.deviceId,
      name: 'Test Android',
      platform: 'android',
      kind: 'emulator',
      status: 'connected',
    },
  ];
  return { store, project, target };
}
it('publishes only nonce-proven process logs and revokes identity on runtime replacement', async () => {
  const { store, project, target } = setup();
  let line: (line: string) => void = () => undefined;
  let stopped = 0;
  const service = new NativeService(store, {
    inspect: () => Promise.resolve(binding),
    valid: () => Promise.resolve(true),
    stream: (_binding, receive) => {
      line = receive;
      return () => {
        stopped++;
      };
    },
  });
  store.nativePeers.set(target.id, {
    target,
    project,
    send: (message) => {
      assert(
        message &&
          typeof message === 'object' &&
          'nonce' in message &&
          typeof message.nonce === 'string',
      );
      line('1700000000.1 42 42 I Test: before proof');
      line('1700000000.1 99 99 I Test: BKB_BINDING_V1:' + message.nonce);
      line('         1700000000.1 42 42 I ReactNativeJS: BKB_BINDING_V1:' + message.nonce);
      line('1700000000.2 42 42 I Test: owned native event');
      line('1700000000.2 99 99 I Test: other process');
    },
  });
  try {
    await service.action({
      operation: 'start',
      workspaceId: project.workspaceId,
      targetId: target.id,
      deviceId: binding.deviceId,
    });
    await expect.poll(() => store.snapshot().events.length, { timeout: 3000 }).toBe(1);
    expect(store.snapshot().events[0]).toMatchObject({
      source: 'native',
      deviceId: binding.deviceId,
      processId: 42,
      name: 'owned native event',
    });
    store.runtimeLog(target, 'JS event', {}, 'info');
    store.clearEvents({
      workspaceId: project.workspaceId,
      targetId: 'all',
      deviceId: 'all',
      metroEndpoint: 'all',
      layer: 'console',
    });
    expect(store.snapshot().events.map((event) => event.source)).toEqual(['native']);
    store.nativePeers.delete(target.id);
    await expect.poll(() => store.nativeLogs[0]?.status, { timeout: 3000 }).toBe('unavailable');
    expect(store.targets.get(target.id)?.binding).toBeUndefined();
    expect(stopped).toBeGreaterThan(0);
  } finally {
    service.close();
  }
});
it('rejects a late process proof when its registered workspace is replaced', async () => {
  const { store, project, target } = setup();
  let finish: (binding: NativeBinding) => void = () => undefined;
  const inspect = new Promise<NativeBinding>((resolve) => {
    finish = resolve;
  });
  const service = new NativeService(store, {
    inspect: () => inspect,
    valid: () => Promise.resolve(true),
    stream: () => () => undefined,
  });
  store.nativePeers.set(target.id, { project, target, send: () => undefined });
  try {
    const pending = service.action({
      operation: 'verify',
      workspaceId: project.workspaceId,
      targetId: target.id,
      deviceId: binding.deviceId,
    });
    store.projects.set(project.workspaceId, { ...project, token: 'replacement' });
    finish(binding);
    await expect(pending).rejects.toThrow('Runtime changed');
    expect(store.nativeLogs).toEqual([]);
  } finally {
    service.close();
  }
});
it('checks Android application UID, boot and process birth instead of trusting a PID alone', async () => {
  const boot = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  let started = '17';
  const stat = () =>
    '42 (com.example) S ' +
    Array.from({ length: 19 }, (_, index) => (index === 18 ? started : '0')).join(' ');
  const run = (_command: string, args: string[]): Promise<string> => {
    if (args.includes('pidof')) return Promise.resolve('42');
    if (args.includes('-u')) return Promise.resolve('100');
    if (args.includes('/proc/sys/kernel/random/boot_id')) return Promise.resolve(boot);
    if (args.includes('/proc/42/status'))
      return Promise.resolve(stat() + '\nUid:\t100 100 100 100\ncom.example.app\0');
    return Promise.resolve(stat());
  };
  const identity = await androidProcess(
    binding.deviceId,
    binding.appId,
    run,
    new AbortController().signal,
  );
  expect(await androidValid({ ...binding, ...identity }, run)).toBe(true);
  started = '18';
  expect(await androidValid({ ...binding, ...identity }, run)).toBe(false);
});
it('keeps native challenge handling development-only and isolates native-hook errors', () => {
  const log = vi.fn();
  vi.stubGlobal('__DEV__', true);
  vi.stubGlobal('nativeLoggingHook', log);
  try {
    handleNativeBinding({
      type: 'native-binding-challenge',
      nonce: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    });
    expect(log).toHaveBeenCalledTimes(1);
    handleNativeBinding({ type: 'native-binding-challenge', nonce: 'invalid' });
    expect(log).toHaveBeenCalledTimes(1);
    vi.stubGlobal('__DEV__', false);
    handleNativeBinding({
      type: 'native-binding-challenge',
      nonce: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    });
    expect(log).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('expires an active binding when the native socket survives a JS runtime reload', async () => {
  vi.useFakeTimers();
  const { store, project, target } = setup();
  let receive: (line: string) => void = () => undefined;
  let first = true;
  const service = new NativeService(store, {
    inspect: () => Promise.resolve(binding),
    valid: () => Promise.resolve(true),
    stream: (_binding, line) => {
      receive = line;
      return () => undefined;
    },
  });
  store.nativePeers.set(target.id, {
    target,
    project,
    send: (message) => {
      if (!first) return;
      first = false;
      assert(message && typeof message === 'object' && 'nonce' in message);
      receive('1700000000.1 42 42 I ReactNativeJS: BKB_BINDING_V1:' + String(message.nonce));
    },
  });
  try {
    await service.action({
      operation: 'start',
      workspaceId: project.workspaceId,
      targetId: target.id,
      deviceId: binding.deviceId,
    });
    await vi.advanceTimersByTimeAsync(8000);
    expect(store.nativeLogs[0]?.status).toBe('unavailable');
    expect(store.targets.get(target.id)?.binding).toBeUndefined();
  } finally {
    service.close();
    vi.useRealTimers();
  }
});
