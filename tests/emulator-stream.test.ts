import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findEmulator, parseDiscovery } from '../apps/desktop/src/main/emulator-stream';

const discovery = [
  'emulator.version=36.3.10.0',
  'port.serial=5554',
  'grpc.port=8554',
  'grpc.token=secret=value',
  'cmdline="/emulator/qemu" "@pixel"',
].join('\n');

describe('emulator discovery', () => {
  it('reads the adb serial, gRPC port and token', () => {
    expect(parseDiscovery(discovery)).toEqual({
      serial: 'emulator-5554',
      port: 8554,
      token: 'secret=value',
    });
  });

  it('finds the endpoint for one serial only', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'bkb-avd-'));
    await writeFile(join(directory, 'pid_1.ini'), discovery);
    await writeFile(join(directory, 'pid_2.ini'), 'port.serial=5556\ngrpc.port=8556\n');
    expect(await findEmulator('emulator-5554', directory)).toEqual({
      serial: 'emulator-5554',
      port: 8554,
      token: 'secret=value',
    });
    expect(await findEmulator('emulator-5556', directory)).toBeUndefined();
    expect(await findEmulator('emulator-5554', join(directory, 'missing'))).toBeUndefined();
  });
});
