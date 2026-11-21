import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { android } from './android.mjs';

export async function captureNativeEvidence(serial, fixture, directory, adb = android(serial)) {
  const pid = adb(['shell', 'pidof', fixture.appId]).trim();
  if (!/^\d+$/.test(pid)) throw new Error('Fixture must have one unambiguous main process.');
  const status = adb(['shell', 'run-as', fixture.appId, 'cat', `/proc/${pid}/status`]);
  const stat = adb(['shell', 'run-as', fixture.appId, 'cat', `/proc/${pid}/stat`]);
  const uid = /^Uid:\s+(\d+)/m.exec(status)?.[1];
  const startedTicks = stat
    .slice(stat.lastIndexOf(')') + 2)
    .trim()
    .split(/\s+/)[19];
  if (!uid || !startedTicks) throw new Error('Fixture process identity could not be verified.');
  const logs = adb(['logcat', '--pid=' + pid, '-d', '-t', '500']);
  const screenshot = adb(['exec-out', 'screencap', '-p'], {
    encoding: null,
    maxBuffer: 16 * 1024 * 1024,
  });
  await writeFile(join(directory, 'android-logcat.txt'), logs);
  await writeFile(join(directory, 'android-preview.png'), screenshot);
  const currentStat = adb(['shell', 'run-as', fixture.appId, 'cat', `/proc/${pid}/stat`]);
  const currentStarted = currentStat
    .slice(currentStat.lastIndexOf(')') + 2)
    .trim()
    .split(/\s+/)[19];
  if (startedTicks !== currentStarted)
    throw new Error('Fixture process changed during native capture.');
  return {
    appId: fixture.appId,
    pid: Number(pid),
    uid: Number(uid),
    startedTicks,
    sdk: adb(['shell', 'getprop', 'ro.build.version.sdk']).trim(),
    abi: adb(['shell', 'getprop', 'ro.product.cpu.abi']).trim(),
    fixtureConsoleObserved: logs.includes('BKB fixture button: ' + fixture.name),
    preview: 'android-preview.png',
  };
}
