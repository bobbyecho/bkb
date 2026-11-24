import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export interface NativeEntryNames {
  android: string | undefined;
  ios: string | undefined;
}

const ANDROID_PATTERNS = [
  /getJSMainModuleName\s*\(\s*\)\s*(?::\s*String)?\s*=\s*"([^"]+)"/,
  /getJSMainModuleName\s*\(\s*\)[^{]*\{[^}]*?return\s+"([^"]+)"/,
];
const IOS_PATTERN = /(?:jsBundleURLForBundleRoot:\s*@|forBundleRoot:\s*)"([^"]+)"/;

async function findFile(directory: string, pattern: RegExp, depth: number): Promise<string[]> {
  if (depth < 0) return [];
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const found: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isFile() && pattern.test(entry.name)) found.push(path);
    else if (entry.isDirectory() && entry.name !== 'Pods' && entry.name !== 'build')
      found.push(...(await findFile(path, pattern, depth - 1)));
  }
  return found;
}

async function firstMatch(files: string[], patterns: RegExp[]): Promise<string | undefined> {
  for (const file of files) {
    const text = await readFile(file, 'utf8').catch(() => '');
    for (const pattern of patterns) {
      const name = pattern.exec(text)?.[1];
      if (name) return name;
    }
  }
  return undefined;
}

// The JS entry module the native projects load: `getJSMainModuleName` in MainApplication and
// the bundle root in AppDelegate. A native file that does not name it yields undefined.
export async function readNativeEntryNames(root: string): Promise<NativeEntryNames> {
  const application = await findFile(
    join(root, 'android/app/src/main'),
    /^MainApplication\.(java|kt)$/,
    8,
  );
  const delegate = await findFile(join(root, 'ios'), /^AppDelegate\.(m|mm|swift)$/, 3);
  return {
    android: await firstMatch(application, ANDROID_PATTERNS),
    ios: await firstMatch(delegate, [IOS_PATTERN]),
  };
}
