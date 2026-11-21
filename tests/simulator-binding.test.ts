import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { simulatorProcess, simulatorValid } from '../packages/agent/src/native/simulator';
import { parseNativeLine } from '../packages/agent/src/native/platform';
import type { NativeBinding } from '../packages/protocol/src';
import type { RunNative } from '../packages/agent/src/native/types';
const serial = '29C0EAF1-4F3D-4898-A73F-13D9A174C5D1';
const binding: NativeBinding = {
  id: 'proof',
  deviceId: 'ios:' + serial,
  platform: 'ios',
  appId: 'com.example.app',
  pid: 42,
  identity: 'birth',
  verifiedAt: 1,
};
it('uses UID, installed executable and microsecond process birth, rejecting ambiguous processes and PID reuse', async () => {
  const container = await mkdtemp(join(tmpdir(), 'bkb-simulator-'));
  const executable = join(container, 'Native app');
  await writeFile(executable, 'test executable');
  let microseconds = 12;
  let duplicate = false;
  let path = executable;
  const run: RunNative = (command, args) => {
    if (args.includes('get_app_container')) return Promise.resolve(container);
    if (args.includes('launchctl'))
      return Promise.resolve(
        '42 0 UIKitApplication:com.example.app[one]\n' +
          (duplicate ? '43 0 UIKitApplication:com.example.app[two]' : ''),
      );
    if (command === 'plutil') return Promise.resolve('Native app');
    return Promise.resolve(
      JSON.stringify({
        pid: 42,
        uid: 501,
        startSeconds: 1700000000,
        startMicroseconds: microseconds,
        executable: path,
      }),
    );
  };
  try {
    const process = await simulatorProcess(binding.deviceId, binding.appId, run);
    const verified = { ...binding, ...process };
    expect(await simulatorValid(verified, run)).toBe(true);
    microseconds++;
    expect(await simulatorValid(verified, run)).toBe(false);
    duplicate = true;
    await expect(simulatorProcess(binding.deviceId, binding.appId, run)).rejects.toThrow(
      'Expected one',
    );
    duplicate = false;
    path = '/bin/sh';
    await expect(simulatorProcess(binding.deviceId, binding.appId, run)).rejects.toThrow(
      'does not match',
    );
    await expect(simulatorProcess('ios:' + '-'.repeat(36), binding.appId, run)).rejects.toThrow(
      'explicit booted',
    );
  } finally {
    await rm(container, { recursive: true, force: true });
  }
});
it('preserves Unified Logging timestamp, severity and JS relay label while rejecting other process and malformed frames', () => {
  const value = {
    processID: 42,
    timestamp: '2026-11-19 23:56:52.260621+0800',
    messageType: 'Error',
    eventMessage: 'Example error',
    subsystem: 'com.facebook.react.log',
    category: 'javascript',
  };
  expect(parseNativeLine(JSON.stringify(value), binding)).toMatchObject({
    pid: 42,
    timestamp: Date.parse('2026-11-19T15:56:52.260Z'),
    level: 'error',
    tag: 'ReactNativeJS',
  });
  expect(parseNativeLine(JSON.stringify({ ...value, processID: 99 }), binding)).toBeUndefined();
  expect(
    parseNativeLine(JSON.stringify({ ...value, timestamp: 'unknown' }), binding),
  ).toBeUndefined();
  expect(
    parseNativeLine(JSON.stringify({ ...value, messageType: 'unexpected' }), binding),
  ).toBeUndefined();
  expect(
    parseNativeLine(JSON.stringify({ ...value, messageType: 'constructor' }), binding),
  ).toBeUndefined();
  expect(parseNativeLine('not JSON', binding)).toBeUndefined();
});
