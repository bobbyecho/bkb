import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CacheMemory, babelFingerprint } from '../packages/agent/src/metro-cache';
import { metroCommand } from '../packages/agent/src/metro-process';
import type { Project } from '../packages/protocol/src/models';

async function root(files: Record<string, string> = {}): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'bkb-cache-'));
  for (const [name, content] of Object.entries(files)) {
    await mkdir(join(directory, name, '..'), { recursive: true });
    await writeFile(join(directory, name), content);
  }
  return directory;
}

describe('Metro cache fingerprint', () => {
  it('changes with the Babel configuration and the BKB configuration file, not with noise', async () => {
    const directory = await root({ 'babel.config.js': 'module.exports = {};' });
    const base = await babelFingerprint(directory);
    expect(await babelFingerprint(directory)).toBe(base);
    await writeFile(join(directory, 'README.md'), 'unrelated');
    expect(await babelFingerprint(directory)).toBe(base);
    await writeFile(join(directory, 'babel.config.js'), "module.exports = { plugins: ['x'] };");
    const edited = await babelFingerprint(directory);
    expect(edited).not.toBe(base);
    await writeFile(join(directory, 'bkb.config.json'), '{"a":1}');
    const paired = await babelFingerprint(directory);
    expect(paired).not.toBe(edited);
    await writeFile(join(directory, 'bkb.config.json'), '{"a":2}');
    expect(await babelFingerprint(directory)).toBe(paired);
  });

  it('changes when dependencies are reinstalled', async () => {
    const directory = await root({ 'node_modules/.package-lock.json': '{"v":1}' });
    const base = await babelFingerprint(directory);
    await writeFile(join(directory, 'node_modules/.package-lock.json'), '{"v":2}');
    expect(await babelFingerprint(directory)).not.toBe(base);
  });

  it('reads the babel key of package.json', async () => {
    const one = await root({ 'package.json': '{"babel":{"presets":["a"]}}' });
    const two = await root({ 'package.json': '{"babel":{"presets":["b"]}}' });
    expect(await babelFingerprint(one)).not.toBe(await babelFingerprint(two));
  });
});

describe('Metro cache memory', () => {
  it('reports a change until the fingerprint is remembered', async () => {
    const directory = await root();
    const memory = new CacheMemory(join(directory, 'state', 'metro-cache.json'));
    expect(await memory.changed('workspace', 'one')).toBe(true);
    await memory.remember('workspace', 'one');
    expect(await memory.changed('workspace', 'one')).toBe(false);
    expect(await memory.changed('workspace', 'two')).toBe(true);
    expect(await memory.changed('other', 'one')).toBe(true);
  });
});

describe('Metro command', () => {
  it('adds the cache flag each CLI understands', async () => {
    const directory = await root({
      'node_modules/react-native/cli.js': '',
      'node_modules/expo/bin/cli': '',
    });
    const native = { root: directory, framework: 'react-native' } as Project;
    const expo = { root: directory, framework: 'expo' } as Project;
    expect(metroCommand(native, 8081)).not.toContain('--reset-cache');
    expect(metroCommand(native, 8081, true)).toContain('--reset-cache');
    expect(metroCommand(expo, 8082)).not.toContain('--clear');
    expect(metroCommand(expo, 8082, true)).toContain('--clear');
  });
});
