import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Device, NativeBinding } from '@bkb/protocol';
import { simulatorId } from '../../../../packages/agent/src/native/simulator';
import { androidSerial } from '../../../../packages/agent/src/native/android';
import { validNativeProcess, runNative } from '../../../../packages/agent/src/native/platform';
const execute = promisify(execFile);
export interface CapturedScreen {
  width: number;
  height: number;
  image: string;
}
export function captureCommand(device: Device): { command: string; args: string[] } {
  if (device.platform === 'android')
    return {
      command: 'adb',
      args: ['-s', androidSerial(device.id), 'exec-out', 'screencap', '-p'],
    };
  if (device.kind !== 'simulator')
    throw new Error('Only Android devices and Apple Simulators support preview.');
  return {
    command: 'xcrun',
    args: ['simctl', 'io', simulatorId(device.id), 'screenshot', '--type=png', '-'],
  };
}
export function pngScreen(bytes: Buffer): CapturedScreen {
  if (
    bytes.length < 45 ||
    bytes.length > 16 * 1024 * 1024 ||
    !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString('ascii', 12, 16) !== 'IHDR' ||
    bytes.toString('ascii', bytes.length - 8, bytes.length - 4) !== 'IEND'
  )
    throw new Error('The device returned an invalid or oversized PNG screen.');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height || width > 8192 || height > 8192 || width * height > 32000000)
    throw new Error('The device screen exceeds supported dimensions.');
  return { width, height, image: 'data:image/png;base64,' + bytes.toString('base64') };
}
export async function captureScreen(device: Device, signal: AbortSignal): Promise<CapturedScreen> {
  const { command, args } = captureCommand(device);
  try {
    const { stdout } = await execute(command, args, {
      encoding: 'buffer',
      timeout: 8000,
      maxBuffer: 16 * 1024 * 1024,
      signal,
      killSignal: 'SIGKILL',
      windowsHide: true,
    });
    return pngScreen(stdout);
  } catch (error) {
    throw new Error(
      'Screen capture failed. Check device authorization, tooling and screen capture restrictions, then start preview again.',
      { cause: error },
    );
  }
}
export function previewProcessValid(binding: NativeBinding, signal: AbortSignal): Promise<boolean> {
  return validNativeProcess(binding, (command, args) => runNative(command, args, signal));
}
