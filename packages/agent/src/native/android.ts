import type { NativeBinding } from '@bkb/protocol';
import type { RunNative } from './types';
export function processStart(stat: string): string {
  const started = stat
    .slice(stat.lastIndexOf(')') + 2)
    .trim()
    .split(/\s+/)[19];
  if (!started || !/^\d+$/.test(started))
    throw new Error('Cannot establish the native process birth identity.');
  return started;
}
export function androidSerial(id: string): string {
  if (!/^android:[A-Za-z0-9][A-Za-z0-9_.:-]{0,200}$/.test(id))
    throw new Error('Invalid Android device identity.');
  return id.slice(8);
}
export async function androidProcess(
  deviceId: string,
  appId: string,
  run: RunNative,
  signal: AbortSignal,
): Promise<Pick<NativeBinding, 'pid' | 'identity'>> {
  const serial = androidSerial(deviceId);
  const adb = (args: string[]) => run('adb', ['-s', serial, ...args], signal);
  const pid = (await adb(['shell', 'pidof', appId])).trim();
  if (!/^[1-9]\d*$/.test(pid))
    throw new Error(
      'Expected one running main application process. Resolve the device/app selection.',
    );
  const [details, uid, boot] = await Promise.all([
    adb([
      'shell',
      'run-as',
      appId,
      'cat',
      '/proc/' + pid + '/stat',
      '/proc/' + pid + '/status',
      '/proc/' + pid + '/cmdline',
    ]),
    adb(['shell', 'run-as', appId, 'id', '-u']),
    adb(['shell', 'cat', '/proc/sys/kernel/random/boot_id']),
  ]);
  const user = /^Uid:\s+(\d+)/m.exec(details)?.[1];
  const command = details.split('\n').at(-1)?.split('\0')[0];
  if (!user || user !== uid.trim() || command !== appId || !/^[a-f0-9-]{36}$/.test(boot.trim()))
    throw new Error(
      'Application UID/executable could not be verified. A debuggable native build is required.',
    );
  return {
    pid: Number(pid),
    identity: [boot.trim(), user, processStart(details.split('\n')[0] ?? '')].join(':'),
  };
}
export async function androidValid(binding: NativeBinding, run: RunNative): Promise<boolean> {
  const serial = androidSerial(binding.deviceId);
  const [stat, boot] = await Promise.all([
    run('adb', [
      '-s',
      serial,
      'shell',
      'run-as',
      binding.appId,
      'cat',
      '/proc/' + binding.pid + '/stat',
    ]),
    run('adb', ['-s', serial, 'shell', 'cat', '/proc/sys/kernel/random/boot_id']),
  ]);
  const [expectedBoot, , expectedStart] = binding.identity.split(':');
  return boot.trim() === expectedBoot && processStart(stat) === expectedStart;
}
