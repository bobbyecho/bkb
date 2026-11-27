import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isSemver } from '../scripts/release/semver.mjs';
import {
  readVersion,
  syncVersions,
  versionMismatches,
  withVersion,
} from '../scripts/release/version-sync.mjs';

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()?.();
});

async function repository(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-version-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  for (const [path, text] of Object.entries({ 'fixtures/.keep': '', ...files })) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
}

const plugin = `{\n  "name": "@bkbdev/plugin-zustand",\n  "version": "0.1.0",\n  "peerDependencies": {\n    "@bkbdev/core": ">=0.1.0"\n  }\n}\n`;

describe('semantic versions', () => {
  it.each(['1.0.0', '0.1.0', '12.34.56', '1.0.0-beta.1', '2.0.0-rc.1'])('accepts %s', (version) =>
    expect(isSemver(version)).toBe(true),
  );
  it.each(['1', '1.0', 'v1.0.0', '01.0.0', '1.0.0.0', '1.0.0-', 'latest', ''])(
    'rejects %s',
    (version) => expect(isSemver(version)).toBe(false),
  );
});

describe('writing one version into a file', () => {
  it('changes the package version and the core peer range, and nothing else', () => {
    expect(withVersion('packages/plugins/zustand/package.json', plugin, '1.2.3')).toBe(
      plugin.replace('"0.1.0"', '"1.2.3"').replace('>=0.1.0', '^1.2.3'),
    );
  });

  it('leaves the peer range of a package that is not a plugin alone', () => {
    const text =
      '{\n  "version": "0.1.0",\n  "peerDependencies": {\n    "@bkbdev/core": ">=0.1.0"\n  }\n}\n';
    expect(withVersion('apps/desktop/package.json', text, '1.0.0')).toContain('">=0.1.0"');
  });

  it('updates the podspec', () => {
    expect(
      withVersion(
        'packages/sdk/inspector/BKBInspector.podspec',
        "  spec.version = '0.1.0'\n",
        '1.0.0',
      ),
    ).toBe("  spec.version = '1.0.0'\n");
  });

  it('updates fixture archive names, locked versions and peer ranges, but not file: references', () => {
    const lock = [
      '"@bkbdev/core": "file:../../.bkb-local/artifacts/bkbdev-core-0.1.0.tgz",',
      '"node_modules/@bkbdev/plugin-renders": {',
      '  "version": "0.1.0",',
      '  "resolved": "file:../../.bkb-local/artifacts/bkbdev-plugin-renders-0.1.0.tgz",',
      '  "peerDependencies": { "@bkbdev/core": ">=0.1.0" }',
      '}',
    ].join('\n');
    const next = withVersion('fixtures/expo-058/package-lock.json', lock, '1.0.0');
    expect(next).toContain(
      '"@bkbdev/core": "file:../../.bkb-local/artifacts/bkbdev-core-1.0.0.tgz"',
    );
    expect(next).toContain('"version": "1.0.0"');
    expect(next).toContain('bkbdev-plugin-renders-1.0.0.tgz');
    expect(next).toContain('"@bkbdev/core": "^1.0.0"');
  });

  it('is idempotent', () => {
    const once = withVersion('packages/plugins/zustand/package.json', plugin, '1.2.3');
    expect(withVersion('packages/plugins/zustand/package.json', once, '1.2.3')).toBe(once);
  });
});

describe('syncing a repository', () => {
  it('writes the version everywhere, reports what changed and then reports nothing', async () => {
    const root = await repository({
      'package.json': '{\n  "version": "0.1.0"\n}\n',
      'packages/plugins/zustand/package.json': plugin,
    });
    expect(await syncVersions(root, '1.0.0')).toEqual([
      'package.json',
      'packages/plugins/zustand/package.json',
    ]);
    expect(await readVersion(root)).toBe('1.0.0');
    expect(await syncVersions(root, '1.0.0')).toEqual([]);
    expect(await versionMismatches(root, '1.0.0')).toEqual([]);
    expect(await versionMismatches(root, '1.1.0')).toHaveLength(2);
  });

  it('refuses a version that is not semantic', async () => {
    await expect(syncVersions(await repository({}), '1.0')).rejects.toThrow(
      'not a semantic version',
    );
  });
});

describe('this repository', () => {
  it('says the root version in every manifest, plugin peer range, podspec and fixture', async () => {
    const version = await readVersion('.');
    expect(await versionMismatches('.', version)).toEqual([]);
    const cli = JSON.parse(await readFile('packages/cli/package.json', 'utf8')) as {
      version: string;
    };
    expect(cli.version).toBe(version);
  });
});
