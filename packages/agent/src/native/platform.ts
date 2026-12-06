import { parseSimulatorLog } from './simulator-log';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import type { ChildProcess } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { randomUUID } from 'node:crypto';
import type { Device, NativeBinding } from '@bkb/protocol';
import { androidProcess, androidValid } from './android';
import { simulatorProcess, simulatorValid } from './simulator';
import type { RunNative, NativeRecord } from './types';
const nativeStreams = new Map<ChildProcess, Promise<void>>();
export async function drainNativeStreams(): Promise<void> {
  const wait = (): Promise<void[]> => Promise.all([...nativeStreams.values()]);
  await Promise.race([wait(), new Promise<void>((resolve) => setTimeout(resolve, 1200))]);
  for (const child of nativeStreams.keys()) child.kill('SIGKILL');
  await Promise.race([wait(), new Promise<void>((resolve) => setTimeout(resolve, 500))]);
}
const DEFAULT_TIMEOUT_MS = 5000;
// An Android package or Apple bundle identifier; safe to pass to a device shell.
export const NATIVE_APP_ID = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_-]*)+$/;

// A command the timeout killed has no stderr, so Node's own message names only the command.
function timedOut(error: unknown): error is { killed: true; signal: 'SIGTERM' } {
  return typeof error === 'object' && error !== null && 'killed' in error && error.killed === true;
}

export const runNative: RunNative = async (command, args, signal, timeoutMs) => {
  const limit = timeoutMs ?? DEFAULT_TIMEOUT_MS;
  try {
    const { stdout } = await promisify(execFile)(command, args, {
      timeout: limit,
      maxBuffer: 1024 * 1024,
      ...(signal ? { signal } : {}),
      env: { ...process.env, LC_ALL: 'C' },
    });
    return stdout;
  } catch (error) {
    if (signal?.aborted || !timedOut(error)) throw error;
    throw new Error(
      `${command} did not answer within ${limit / 1000} s. The device may be busy or frozen.`,
      { cause: error },
    );
  }
};
export async function inspectNativeProcess(
  device: Device,
  appId: string,
  signal: AbortSignal,
  run: RunNative = runNative,
): Promise<NativeBinding> {
  if (device.platform === 'ios' && device.kind !== 'simulator')
    throw new Error('Physical iOS devices are unavailable for this collector.');
  if (device.status !== 'connected') throw new Error('Select an authorized, connected device.');
  if (!NATIVE_APP_ID.test(appId))
    throw new Error('The SDK application ID is not a native package/bundle ID.');
  const process =
    device.platform === 'android'
      ? await androidProcess(device.id, appId, run, signal)
      : await simulatorProcess(device.id, appId, run, signal);
  return {
    ...process,
    appId,
    deviceId: device.id,
    platform: device.platform,
    id: randomUUID(),
    verifiedAt: Date.now(),
  };
}
export async function validNativeProcess(
  binding: NativeBinding,
  run: RunNative = runNative,
): Promise<boolean> {
  try {
    return binding.platform === 'android'
      ? await androidValid(binding, run)
      : await simulatorValid(binding, run);
  } catch {
    return false;
  }
}
export function parseNativeLine(line: string, binding: NativeBinding): NativeRecord | undefined {
  if (binding.platform === 'ios') return parseSimulatorLog(line, binding);
  const match = /^\s*(\d+\.\d+)\s+(\d+)\s+\d+\s+([VDIWEF])\s+([^:]+):\s?(.*)$/.exec(line);
  if (!match || Number(match[2]) !== binding.pid) return;
  if (!Number.isFinite(Number(match[1]) * 1000)) return;
  return {
    timestamp: Number(match[1]) * 1000,
    pid: binding.pid,
    level:
      match[3] === 'E' || match[3] === 'F'
        ? 'error'
        : match[3] === 'W'
          ? 'warn'
          : match[3] === 'I'
            ? 'info'
            : 'debug',
    tag: (match[4] ?? 'native').trim().slice(0, 128) || 'native',
    message: (match[5] ?? '').slice(0, 8192),
  };
}
export function streamNative(
  binding: NativeBinding,
  line: (value: string) => void,
  failed: (reason: string) => void,
): () => void {
  const serial = binding.deviceId.slice(binding.deviceId.indexOf(':') + 1);
  const command = binding.platform === 'android' ? 'adb' : 'xcrun';
  const args =
    binding.platform === 'android'
      ? ['-s', serial, 'logcat', '--pid=' + binding.pid, '-v', 'epoch', '-T', '200']
      : [
          'simctl',
          'spawn',
          serial,
          'log',
          'stream',
          '--style',
          'ndjson',
          '--level',
          'debug',
          '--process',
          String(binding.pid),
        ];
  const child = spawn(command, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
  nativeStreams.set(
    child,
    new Promise<void>((resolve) =>
      child.once('close', () => {
        nativeStreams.delete(child);
        resolve();
      }),
    ),
  );
  const decoder = new StringDecoder('utf8');
  let pending = '';
  let stopped = false;
  child.stdout.on('data', (chunk: Buffer) => {
    if (stopped) return;
    pending += decoder.write(chunk);
    if (Buffer.byteLength(pending) > 65536) {
      failed('Native output exceeded its line buffer. Start capture again.');
      return;
    }
    let newline;
    while ((newline = pending.indexOf('\n')) !== -1) {
      const value = pending.slice(0, newline);
      pending = pending.slice(newline + 1);
      line(value);
    }
  });
  child.stderr.on('data', () => undefined);
  child.once('error', () => {
    if (!stopped) failed('Native log tooling is unavailable or cannot access this process.');
  });
  child.once('exit', () => {
    if (!stopped) failed('Native log stream ended. Verify the device and application again.');
  });
  return () => {
    if (stopped) return;
    stopped = true;
    pending = '';
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 1000);
    timer.unref();
    child.once('exit', () => clearTimeout(timer));
  };
}
