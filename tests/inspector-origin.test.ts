import { describe, expect, it } from 'vitest';
import { inspectorOrigin } from '../apps/desktop/src/main/inspector-geometry';
import type { NativeBinding } from '../packages/protocol/src';

const binding = {
  platform: 'android',
  deviceId: 'android:emulator-5554',
  appId: 'com.example.app',
} as NativeBinding;
const content =
  '<node package="com.example.app" resource-id="android:id/content" bounds="[0,24][600,1200]" />';

// A device whose UI Automator dump fails `failures` times, as it does right after an app opens.
function device(failures: number): {
  run: (c: string, a: string[]) => Promise<string>;
  dumps: () => number;
} {
  let dumps = 0;
  return {
    dumps: () => dumps,
    run: (_command, args) => {
      if (args.includes('dump')) {
        dumps++;
        return dumps <= failures
          ? Promise.reject(new Error('ERROR: null root node returned by UiTestAutomationBridge.'))
          : Promise.resolve('UI hierchary dumped');
      }
      return Promise.resolve(args.includes('cat') ? content : '');
    },
  };
}

describe('inspector screen origin', () => {
  it('retries a dump that fails while the app is still opening', async () => {
    const fake = device(2);
    expect(await inspectorOrigin(binding, new AbortController().signal, fake.run, 1)).toEqual({
      x: 0,
      y: 24,
    });
    expect(fake.dumps()).toBe(3);
  });

  it('gives up with a readable reason after several failures', async () => {
    const fake = device(99);
    await expect(
      inspectorOrigin(binding, new AbortController().signal, fake.run, 1),
    ).rejects.toThrow("Could not read the app's screen layout");
    expect(fake.dumps()).toBe(5);
  });

  it('stops at once when the inspection is cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const fake = device(99);
    await expect(inspectorOrigin(binding, controller.signal, fake.run, 1)).rejects.toThrow(
      'null root node',
    );
    expect(fake.dumps()).toBe(1);
  });
});
