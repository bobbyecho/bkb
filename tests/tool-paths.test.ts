import { describe, expect, it } from 'vitest';
import { androidToolDirectories, findTool, withToolPath } from '../packages/agent/src/tool-paths';

const present = new Set([
  '/sdk/platform-tools/adb',
  '/home/dev/Library/Android/sdk/platform-tools/adb',
  '/usr/bin/xcrun',
]);
const exists = (path: string): boolean => present.has(path);

describe('tool paths', () => {
  it('finds Android platform-tools from ANDROID_HOME and the default SDK location', () => {
    expect(androidToolDirectories({ ANDROID_HOME: '/sdk' }, '/home/dev', exists)).toEqual([
      '/sdk/platform-tools',
      '/home/dev/Library/Android/sdk/platform-tools',
    ]);
  });

  it('appends missing directories to a launchd PATH without reordering it', () => {
    expect(withToolPath({ PATH: '/usr/bin:/bin', ANDROID_HOME: '/sdk' }, '/nobody', exists)).toBe(
      '/usr/bin:/bin:/sdk/platform-tools',
    );
    expect(
      withToolPath({ PATH: '/sdk/platform-tools:/bin', ANDROID_HOME: '/sdk' }, '/x', exists),
    ).toBe('/sdk/platform-tools:/bin');
  });

  it('locates a tool on a PATH value', () => {
    expect(findTool('xcrun', '/bin:/usr/bin', exists)).toBe('/usr/bin/xcrun');
    expect(findTool('adb', '/bin:/usr/bin', exists)).toBeUndefined();
  });
});
