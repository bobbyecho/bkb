import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Project } from '@bkb/protocol/models';

const MAX_MANIFEST_BYTES = 1024 * 1024;
const MANIFEST = 'android/app/src/main/AndroidManifest.xml';

// `<activity ...>...</activity>` or `<activity-alias ...>...</activity-alias>`, self-closing
// elements included so one never swallows the element after it.
function elementPattern(name: string): RegExp {
  return new RegExp(`<${name}(?=[\\s/>])[^>]*?(?:/>|>[\\s\\S]*?</${name}>)`, 'g');
}

function launchesApp(element: string): boolean {
  return (
    element.includes('android.intent.action.MAIN') &&
    element.includes('android.intent.category.LAUNCHER')
  );
}

type LauncherSource = 'activity' | 'alias' | 'none';

// Where the manifest puts the launcher intent. Expo CLI starts the app through an `<activity>`
// and does not read `<activity-alias>`, which dynamic app icons use for their launcher entries.
export function launcherSource(manifest: string): LauncherSource {
  const text = manifest.replace(/<!--[\s\S]*?-->/g, '');
  if ((text.match(elementPattern('activity')) ?? []).some(launchesApp)) return 'activity';
  if ((text.match(elementPattern('activity-alias')) ?? []).some(launchesApp)) return 'alias';
  return 'none';
}

async function readManifest(root: string): Promise<string | undefined> {
  try {
    const text = await readFile(join(root, MANIFEST), 'utf8');
    return text.length > MAX_MANIFEST_BYTES ? undefined : text;
  } catch {
    return undefined;
  }
}

async function hasNativeFolders(root: string): Promise<boolean> {
  const exists = async (folder: string): Promise<boolean> =>
    stat(join(root, folder)).then(
      (info) => info.isDirectory(),
      () => false,
    );
  return (await exists('android')) || (await exists('ios'));
}

// Which CLI builds and starts the project: Expo CLI or the React Native CLI. The `expo` package
// alone does not decide it, because bare React Native apps install it for Expo modules.
//   - no `expo` package: React Native CLI
//   - no `android/` and `ios/` folders: Expo (CNG creates them when Expo CLI builds)
//   - a manifest whose launcher is only on `<activity-alias>`: React Native CLI, since Expo CLI
//     fails with "missing a runnable activity element" on it
//   - anything else, including an unreadable manifest: Expo, the previous behaviour
export async function detectRunEngine(
  root: string,
  hasExpoPackage: boolean,
): Promise<Project['framework']> {
  if (!hasExpoPackage) return 'react-native';
  if (!(await hasNativeFolders(root))) return 'expo';
  const manifest = await readManifest(root);
  return manifest !== undefined && launcherSource(manifest) === 'alias' ? 'react-native' : 'expo';
}
