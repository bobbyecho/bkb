import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectRunEngine, launcherSource } from '../packages/agent/src/run-engine';

const MAIN_LAUNCHER = `
  <intent-filter>
    <action android:name="android.intent.action.MAIN" />
    <category android:name="android.intent.category.LAUNCHER" />
  </intent-filter>`;

const DIRECT = `<manifest><application>
  <activity android:name=".MainActivity">${MAIN_LAUNCHER}</activity>
</application></manifest>`;

// The ModernizeConsumer shape: the launcher entries belong to dynamic-icon aliases.
const ALIAS_ONLY = `<manifest><application>
  <activity android:name=".MainActivity" android:exported="true">
    <intent-filter><action android:name="android.intent.action.VIEW" /></intent-filter>
  </activity>
  <activity-alias android:name="\${applicationId}.Default" android:targetActivity=".MainActivity">
    ${MAIN_LAUNCHER}
  </activity-alias>
</application></manifest>`;

describe('launcherSource', () => {
  it('finds the launcher on an activity or only on an alias', () => {
    expect(launcherSource(DIRECT)).toBe('activity');
    expect(launcherSource(ALIAS_ONLY)).toBe('alias');
    expect(launcherSource('<manifest><application/></manifest>')).toBe('none');
  });

  it('does not let a self-closing activity swallow the next element', () => {
    const manifest = `<manifest><application>
      <activity android:name=".Dev" />
      <activity-alias android:name=".A" android:targetActivity=".Dev">${MAIN_LAUNCHER}</activity-alias>
    </application></manifest>`;
    expect(launcherSource(manifest)).toBe('alias');
  });

  it('ignores a launcher inside a comment', () => {
    const manifest = `<manifest><application>
      <!-- <activity android:name=".Old">${MAIN_LAUNCHER}</activity> -->
      <activity-alias android:name=".A" android:targetActivity=".Main">${MAIN_LAUNCHER}</activity-alias>
    </application></manifest>`;
    expect(launcherSource(manifest)).toBe('alias');
  });
});

describe('detectRunEngine', () => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  async function project(files: Record<string, string>): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), 'bkb-engine-'));
    roots.push(root);
    for (const [path, content] of Object.entries(files)) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), content);
    }
    return root;
  }
  const manifest = (content: string): Record<string, string> => ({
    'android/app/src/main/AndroidManifest.xml': content,
  });

  it('uses the React Native CLI without the expo package', async () => {
    expect(await detectRunEngine(await project(manifest(DIRECT)), false)).toBe('react-native');
  });

  it('uses Expo for a CNG project without native folders', async () => {
    expect(await detectRunEngine(await project({ 'app.json': '{}' }), true)).toBe('expo');
  });

  it('uses Expo for bare Expo with a direct launcher activity', async () => {
    expect(await detectRunEngine(await project(manifest(DIRECT)), true)).toBe('expo');
  });

  it('uses the React Native CLI when the launcher is only on activity aliases', async () => {
    expect(await detectRunEngine(await project(manifest(ALIAS_ONLY)), true)).toBe('react-native');
  });

  it('keeps Expo for an unreadable manifest or an iOS-only native folder', async () => {
    expect(await detectRunEngine(await project({ 'android/build.gradle': '' }), true)).toBe('expo');
    expect(await detectRunEngine(await project({ 'ios/Podfile': '' }), true)).toBe('expo');
  });
});
