import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { APP_ID_PATTERN } from '@bkb/protocol/bkb-config';
import { readJsonFile } from './json-file';

// Native application ID from Expo config, Android Gradle or the iOS project, in that order.
export async function detectAppId(root: string): Promise<string | undefined> {
  const candidates = [
    await expoAppId(root),
    await matchFile(
      join(root, 'android/app/build.gradle'),
      /applicationId\s*=?\s*["']([^"']+)["']/,
    ),
    await matchFile(
      join(root, 'android/app/build.gradle.kts'),
      /applicationId\s*=\s*["']([^"']+)["']/,
    ),
    await iosBundleId(root),
  ];
  return candidates.find((value): value is string => !!value && APP_ID_PATTERN.test(value));
}

async function expoAppId(root: string): Promise<string | undefined> {
  const config = (await readJsonFile(join(root, 'app.json'))) as
    | { expo?: { android?: { package?: unknown }; ios?: { bundleIdentifier?: unknown } } }
    | undefined;
  const value = config?.expo?.android?.package ?? config?.expo?.ios?.bundleIdentifier;
  return typeof value === 'string' ? value : undefined;
}

async function iosBundleId(root: string): Promise<string | undefined> {
  const entries = await readdir(join(root, 'ios')).catch(() => []);
  for (const entry of entries.filter((name) => name.endsWith('.xcodeproj'))) {
    const id = await matchFile(
      join(root, 'ios', entry, 'project.pbxproj'),
      /PRODUCT_BUNDLE_IDENTIFIER = "?([A-Za-z0-9._-]+)"?;/,
    );
    if (id) return id;
  }
  return undefined;
}

async function matchFile(path: string, pattern: RegExp): Promise<string | undefined> {
  const content = await readFile(path, 'utf8').catch(() => '');
  return pattern.exec(content)?.[1];
}
