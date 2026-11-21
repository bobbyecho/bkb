import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

type Exists = (path: string) => boolean;

// Apps opened from Finder or a .dmg get launchd's minimal PATH, not the shell's. These are
// the usual Android SDK locations that BKB adds so `adb` resolves without shell setup.
export function androidToolDirectories(
  env: NodeJS.ProcessEnv,
  home: string = homedir(),
  exists: Exists = existsSync,
): string[] {
  const candidates = [
    env.ANDROID_HOME && join(env.ANDROID_HOME, 'platform-tools'),
    env.ANDROID_SDK_ROOT && join(env.ANDROID_SDK_ROOT, 'platform-tools'),
    join(home, 'Library/Android/sdk/platform-tools'),
    join(home, 'Android/Sdk/platform-tools'),
    '/opt/homebrew/share/android-commandlinetools/platform-tools',
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
  return [...new Set(candidates.filter((dir): dir is string => !!dir && exists(join(dir, 'adb'))))];
}

// PATH with discovered tool directories appended after the existing entries, so a
// developer's own PATH order still wins.
export function withToolPath(
  env: NodeJS.ProcessEnv,
  home: string = homedir(),
  exists: Exists = existsSync,
): string {
  const current = (env.PATH ?? '').split(delimiter).filter(Boolean);
  const added = androidToolDirectories(env, home, exists).filter((dir) => !current.includes(dir));
  return [...current, ...added].join(delimiter);
}

export function findTool(
  name: string,
  pathValue: string | undefined,
  exists: Exists = existsSync,
): string | undefined {
  for (const dir of (pathValue ?? '').split(delimiter).filter(Boolean)) {
    const candidate = join(dir, name);
    if (exists(candidate)) return candidate;
  }
  return undefined;
}
