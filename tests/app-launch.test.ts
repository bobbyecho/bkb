import { describe, expect, it } from 'vitest';
import { devClientLink, launchApp, withDebugHost } from '../packages/agent/src/app-launch';
import { runNative } from '../packages/agent/src/native/platform';
import type { Device } from '../packages/protocol/src/models';

const emulator: Device = {
  id: 'android:emulator-5554',
  name: 'Pixel',
  platform: 'android',
  kind: 'emulator',
  status: 'connected',
};

describe('app launch', () => {
  it('sets the debug host and keeps other preferences', () => {
    const xml = '<?xml version="1.0"?><map><boolean name="js_dev_mode_debug" value="true" /></map>';
    expect(withDebugHost(xml, 8088)).toBe(
      '<?xml version="1.0"?><map><boolean name="js_dev_mode_debug" value="true" />' +
        '<string name="debug_http_host">127.0.0.1:8088</string></map>',
    );
    expect(
      withDebugHost('<map><string name="debug_http_host">10.0.2.2:8081</string></map>', 8090),
    ).toBe('<map><string name="debug_http_host">127.0.0.1:8090</string></map>');
  });

  it('builds the Expo dev-client link for the Metro port', () => {
    expect(devClientLink('exp+orders', 8081)).toBe(
      'exp+orders://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081',
    );
  });

  it('reverses the port, points the app at Metro and launches it', async () => {
    const calls: string[] = [];
    await launchApp(emulator, { appId: 'com.orders', port: 8088 }, (_command, args) => {
      calls.push(args.slice(2, 5).join(' '));
      return Promise.resolve(args.includes('path') ? 'package:/data/app/base.apk' : '');
    });
    expect(calls).toEqual([
      'shell pm path',
      'reverse tcp:8088 tcp:8088',
      'shell am force-stop',
      'shell run-as com.orders',
      'shell run-as com.orders',
      'shell monkey -p',
    ]);
  });

  it('explains when the development build is missing', async () => {
    await expect(
      launchApp(emulator, { appId: 'com.orders', port: 8088 }, () => Promise.resolve('')),
    ).rejects.toThrow('Use Build & install first');
  });

  it('gives the launch commands more time than the default, for a cold start', async () => {
    const limits: Array<number | undefined> = [];
    await launchApp(
      emulator,
      { appId: 'com.orders', port: 8088 },
      (_command, args, _signal, limit) => {
        if (args.includes('monkey')) limits.push(limit);
        return Promise.resolve(args.includes('path') ? 'package:/data/app/base.apk' : '');
      },
    );
    expect(limits).toEqual([30_000]);
  });
});

describe('runNative', () => {
  it('says that a command timed out instead of naming only the command', async () => {
    const slow = ['-e', 'setTimeout(() => undefined, 5000)'];
    await expect(runNative('node', slow, undefined, 100)).rejects.toThrow(
      'node did not answer within 0.1 s',
    );
  });
});
