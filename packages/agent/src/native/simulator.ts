import { join, isAbsolute } from 'node:path';
import { realpath } from 'node:fs/promises';
import { z } from 'zod';
import type { NativeBinding } from '@bkb/protocol';
import type { RunNative } from './types';
const processSchema = z.strictObject({
  pid: z.number().int().positive(),
  uid: z.number().int().nonnegative(),
  startSeconds: z.number().int().positive(),
  startMicroseconds: z.number().int().min(0).max(999999),
  executable: z.string().min(1).max(4096),
});
export function simulatorId(deviceId: string): string {
  if (!/^ios:[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$/.test(deviceId))
    throw new Error(
      'Select an explicit booted Apple Simulator. Physical iOS logs are unavailable.',
    );
  return deviceId.slice(4);
}
async function appPid(
  serial: string,
  appId: string,
  run: RunNative,
  signal?: AbortSignal,
): Promise<number> {
  const listing = await run('xcrun', ['simctl', 'spawn', serial, 'launchctl', 'list'], signal);
  const candidates = listing
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(
      (fields) =>
        fields[2]?.startsWith('UIKitApplication:' + appId + '[') &&
        /^[1-9]\d*$/.test(fields[0] ?? ''),
    );
  if (candidates.length !== 1)
    throw new Error('Expected one Simulator process for this installed bundle.');
  return Number(candidates[0]?.[0]);
}
export async function simulatorProcess(
  deviceId: string,
  appId: string,
  run: RunNative,
  signal?: AbortSignal,
): Promise<Pick<NativeBinding, 'pid' | 'identity'>> {
  const serial = simulatorId(deviceId);
  const container = (
    await run('xcrun', ['simctl', 'get_app_container', serial, appId, 'app'], signal)
  ).trim();
  if (!isAbsolute(container)) throw new Error('Simulator app container is not an absolute path.');
  const pid = await appPid(serial, appId, run, signal);
  const process = processSchema.parse(
    JSON.parse(await run(join(__dirname, 'darwin-process'), [String(pid)], signal)),
  );
  const executable = (
    await run(
      'plutil',
      ['-extract', 'CFBundleExecutable', 'raw', '-o', '-', join(container, 'Info.plist')],
      signal,
    )
  ).trim();
  if (!executable || executable.includes('/') || executable === '.' || executable === '..')
    throw new Error('Simulator bundle executable is invalid.');
  if (
    process.pid !== pid ||
    (await realpath(process.executable)) !== (await realpath(join(container, executable)))
  )
    throw new Error('Simulator executable does not match the installed application.');
  return {
    pid,
    identity: JSON.stringify([
      process.uid,
      process.startSeconds,
      process.startMicroseconds,
      process.executable,
    ]),
  };
}
export async function simulatorValid(binding: NativeBinding, run: RunNative): Promise<boolean> {
  const current = await simulatorProcess(binding.deviceId, binding.appId, run);
  return current.pid === binding.pid && current.identity === binding.identity;
}
