import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Device, Project } from '@bkb/protocol';

export interface BuildCommand {
  // `node` runs with the project's Node version; anything else is an executable path.
  file: string;
  args: string[];
  cwd: string;
  serial?: string | undefined;
  // Names the step in a failure message; the build itself has none.
  label?: string;
}

export interface NativeFolder {
  exists: boolean;
  // `git check-ignore` for the folder; undefined outside a Git work tree.
  ignored: boolean | undefined;
}

// What Rebuild app runs before the normal build, so a native library added since the last
// build is part of it:
//   - Expo with Continuous Native Generation (the native folder exists and Git ignores it):
//     `expo prebuild --clean` regenerates it from app config and config plugins. A committed
//     folder is never cleaned, since someone maintains it by hand.
//   - iOS with a Podfile (React Native CLI or Expo bare): `pod install` links new pods.
//   - Android needs nothing: Gradle autolinking runs inside the build.
export function nativePreparation(
  project: Project,
  device: Device,
  folder: NativeFolder,
  exists: (path: string) => boolean = existsSync,
): BuildCommand[] {
  const expo = join(project.root, 'node_modules/expo/bin/cli');
  if (project.framework === 'expo' && exists(expo) && folder.exists && folder.ignored === true) {
    const args = [expo, 'prebuild', '--platform', device.platform, '--clean', '--no-install'];
    return [{ file: 'node', args, cwd: project.root, label: 'Native folder regeneration' }];
  }
  if (device.platform === 'ios' && exists(join(project.root, 'ios/Podfile')))
    return [
      { file: 'pod', args: ['install'], cwd: join(project.root, 'ios'), label: 'pod install' },
    ];
  return [];
}
