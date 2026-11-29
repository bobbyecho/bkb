import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { APP_ID_PATTERN } from '@bkb/protocol/bkb-config';
import { readJsonFile } from './json-file';

export interface DetectedIds {
  android?: string;
  ios?: string;
}

// The native application ID of each platform: Expo config first, then the Gradle file (Android)
// or the Xcode project (iOS).
export async function detectAppIds(root: string): Promise<DetectedIds> {
  const expo = await expoIds(root);
  const android = [
    expo.android,
    await matchFile(
      join(root, 'android/app/build.gradle'),
      /applicationId\s*=?\s*["']([^"']+)["']/,
    ),
    await matchFile(
      join(root, 'android/app/build.gradle.kts'),
      /applicationId\s*=\s*["']([^"']+)["']/,
    ),
  ].find(isAppId);
  const ios = [expo.ios, await iosBundleId(root)].find(isAppId);
  return { ...(android ? { android } : {}), ...(ios ? { ios } : {}) };
}

function isAppId(value: string | undefined): value is string {
  return !!value && APP_ID_PATTERN.test(value);
}

async function expoIds(root: string): Promise<DetectedIds> {
  const config = (await readJsonFile(join(root, 'app.json'))) as
    | { expo?: { android?: { package?: unknown }; ios?: { bundleIdentifier?: unknown } } }
    | undefined;
  const android = config?.expo?.android?.package;
  const ios = config?.expo?.ios?.bundleIdentifier;
  return {
    ...(typeof android === 'string' ? { android } : {}),
    ...(typeof ios === 'string' ? { ios } : {}),
  };
}

// The Xcode scheme Xcode creates with a project has the project's name.
export async function detectIosScheme(root: string): Promise<string | undefined> {
  const entries = await readdir(join(root, 'ios')).catch(() => []);
  const project = entries.find((name) => name.endsWith('.xcodeproj'));
  return project ? project.slice(0, -'.xcodeproj'.length) : undefined;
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
