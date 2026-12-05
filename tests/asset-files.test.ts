import { resolveAssetEntry } from '../packages/agent/src/assets/discovery';
import { fixtureProject } from './project-harness';
import { expect, it } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtemp, copyFile, mkdir, writeFile, symlink, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assetGraphServer, graphAsset } from './asset-explorer-harness';
import { readWorkspaceAsset } from '../packages/agent/src/assets/authorization';
import { rasterDimensions, fontMetadata } from '../packages/agent/src/assets/file-metadata';

it('measures owned graph files, counts distinct duplicates and invalidates old file generations', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'bkb-file-')));
  const first = join(root, 'logo.png');
  const second = join(root, 'logo@2x.png');
  await copyFile(resolve('fixtures/expo-058/assets/favicon.png'), first);
  await copyFile(first, second);
  const graph = await assetGraphServer([{ ...graphAsset(), files: [first, second] }]);
  graph.project.root = root;
  try {
    graph.collect();
    await expect.poll(() => graph.state()[0]?.status).toBe('ready');
    const original = graph.state()[0];
    assert(original);
    const request = {
      workspaceId: graph.project.workspaceId,
      inventoryId: original.id,
      generation: original.generation,
    };
    graph.store.assetExplorer.request({ operation: 'measure', ...request });
    await expect.poll(() => graph.state()[0]?.measurement?.status).toBe('ready');
    const measured = graph.state()[0];
    assert(measured);
    expect(measured.measurement?.measuredFiles).toBe(2);
    expect(() =>
      graph.store.assetExplorer.request({ operation: 'page', ...request, offset: 0 }),
    ).toThrow('generation');
    const current = { ...request, generation: measured.generation };
    const entry = graph.store.assetExplorer.request({ operation: 'page', ...current, offset: 0 })
      .page?.entries[0];
    assert(entry);
    expect(entry.byteBasis).toBe('development-files');
    expect(entry.variants[0]?.measurement).toMatchObject({
      status: 'available',
      width: 48,
      height: 48,
      duplicateFiles: 2,
    });
    const fileRequest = { operation: 'file' as const, ...current, entryId: entry.id, variant: 0 };
    const receipt = graph.store.assetExplorer.request(fileRequest).file;
    assert(receipt);
    await writeFile(first, 'changed');
    await expect(readWorkspaceAsset(root, first, 'png', { expected: receipt })).rejects.toThrow(
      'changed',
    );
    graph.store.assetExplorer.request({ operation: 'measure', ...current });
    expect(() => graph.store.assetExplorer.request(fileRequest)).toThrow('generation');
    await expect.poll(() => graph.state()[0]?.measurement?.status).toBe('ready');
    graph.store.removeProject(graph.project.workspaceId);
    expect(() => graph.store.assetExplorer.request(fileRequest)).toThrow();
  } finally {
    await graph.close();
    await rm(root, { recursive: true, force: true });
  }
});

it('rejects outside paths, symlink escapes, unapproved formats and stale monorepo authority', async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-file-boundary-')));
  const root = join(directory, 'app');
  await mkdir(root);
  const outside = join(directory, 'outside.png');
  await copyFile(resolve('fixtures/expo-058/assets/favicon.png'), outside);
  const link = join(root, 'link.png');
  await symlink(outside, link);
  try {
    await expect(readWorkspaceAsset(root, outside, 'png')).rejects.toThrow('outside');
    await expect(readWorkspaceAsset(root, link, 'png')).rejects.toThrow('outside');
    await expect(readWorkspaceAsset(root, 'https://example.com/logo.png', 'png')).rejects.toThrow(
      'absolute',
    );
    await writeFile(join(root, 'secret.ts'), 'private code');
    await expect(readWorkspaceAsset(root, join(root, 'secret.ts'), 'ts')).rejects.toThrow(
      'not authorized',
    );
    await expect(readWorkspaceAsset(root, link, 'jpg')).rejects.toThrow();
    await writeFile(join(directory, 'pnpm-workspace.yaml'), 'packages:\n  - app\n');
    const { file } = await readWorkspaceAsset(root, outside, 'png');
    expect(file.root).toBe(directory);
    await rm(join(directory, 'pnpm-workspace.yaml'));
    await expect(readWorkspaceAsset(root, outside, 'png', { expected: file })).rejects.toThrow(
      'outside',
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it('bounds truncated raster and font headers and reads Unicode OpenType names', () => {
  expect(rasterDimensions(Buffer.from('GIF89a'), 'gif')).toBeUndefined();
  expect(fontMetadata(Buffer.alloc(12), 'ttf')).toBeUndefined();
  const name = Buffer.from('Fixture Font', 'utf16le').swap16();
  const font = Buffer.alloc(46 + name.length);
  font.writeUInt32BE(65536, 0);
  font.writeUInt16BE(1, 4);
  font.write('name', 12);
  font.writeUInt32BE(28, 20);
  font.writeUInt32BE(18 + name.length, 24);
  font.writeUInt16BE(1, 30);
  font.writeUInt16BE(18, 32);
  font.writeUInt16BE(3, 34);
  font.writeUInt16BE(1, 40);
  font.writeUInt16BE(name.length, 42);
  name.copy(font, 46);
  expect(fontMetadata(font, 'ttf')).toEqual({ format: 'TrueType', family: 'Fixture Font' });
  font.writeUInt32BE(0xffffffff, 20);
  expect(fontMetadata(font, 'ttf')).toBeUndefined();
});

it('detects bundle entries without evaluating project configuration', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bkb-entry-'));
  try {
    const project = { ...fixtureProject(), root };
    await writeFile(join(root, 'package.json'), '{}');
    expect(await resolveAssetEntry(project)).toBe('index');
    await writeFile(join(root, 'package.json'), JSON.stringify({ main: './src/mobile.tsx' }));
    expect(await resolveAssetEntry(project)).toBe('src/mobile.tsx');
    await writeFile(join(root, 'index.js'), 'throw new Error("Do not execute this entry");');
    await writeFile(join(root, 'package.json'), JSON.stringify({ main: 'index.js' }));
    expect(await resolveAssetEntry({ ...project, expoVersion: '53.0.0' })).toBe('index.js');
    await writeFile(join(root, 'package.json'), JSON.stringify({ main: '../outside.js' }));
    await expect(resolveAssetEntry(project)).rejects.toThrow('relative Metro entry');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('takes an Expo entry in a monorepo relative to the monorepo root Metro serves', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'bkb-monorepo-')));
  try {
    await writeFile(join(root, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n");
    const app = join(root, 'apps', 'cashier');
    await mkdir(app, { recursive: true });
    await writeFile(join(app, 'package.json'), JSON.stringify({ main: 'index.js' }));
    await writeFile(join(app, 'index.js'), 'throw new Error("Do not execute this entry");');
    const project = { ...fixtureProject(), root: app };
    expect(await resolveAssetEntry({ ...project, expoVersion: '53.0.0' })).toBe(
      'apps/cashier/index.js',
    );
    expect(await resolveAssetEntry(project)).toBe('index.js');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
