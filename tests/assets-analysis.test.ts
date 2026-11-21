import { expect, it } from 'vitest';
import { writeFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { analyzeArtifacts } from '../packages/agent/src/assets/analyze';
import { attributeBundle, packageForSource } from '../packages/agent/src/assets/source-map';
import { readBounded, sha256 } from '../packages/agent/src/assets/files';
import { artifactHarness } from './assets-harness';

it('accounts for UTF-8 bundle bytes, unmapped newlines, packages and duplicate included files', async () => {
  const fixture = await artifactHarness();
  try {
    const report = await analyzeArtifacts(fixture.filename, fixture.project, 'snapshot');
    expect(report.snapshot.summary.bundleBytes).toBe(7);
    expect(report.snapshot.summary.unattributedBytes).toBe(1);
    expect(report.rows.find((row) => row.category === 'module')?.bytes).toBe(6);
    expect(report.rows.find((row) => row.category === 'package')?.bytes).toBe(6);
    expect(report.snapshot.summary.shippedAssetBytes).toBe(32);
    expect(report.snapshot.duplicateFileCount).toBe(2);
    expect(report.snapshot.bundleSha256).toBe(sha256(fixture.bundle));
    expect(report.snapshot.scope.workspaceId).toBe(fixture.project.workspaceId);
    expect(report.snapshot.gzipBytes).toBeGreaterThan(0);
  } finally {
    await fixture.cleanup();
  }
});

it('rejects changed bundle/map bytes and workspace mismatches', async () => {
  const fixture = await artifactHarness();
  try {
    await writeFile(join(fixture.directory, 'main.jsbundle'), 'changed');
    await expect(analyzeArtifacts(fixture.filename, fixture.project, 'snapshot')).rejects.toThrow(
      'checksum',
    );
    await writeFile(join(fixture.directory, 'main.jsbundle'), fixture.bundle);
    await writeFile(join(fixture.directory, 'main.jsbundle.map'), '{}');
    await expect(analyzeArtifacts(fixture.filename, fixture.project, 'snapshot')).rejects.toThrow(
      'checksum',
    );
    await expect(
      analyzeArtifacts(
        fixture.filename,
        { ...fixture.project, root: fixture.directory },
        'snapshot',
      ),
    ).rejects.toThrow('provenance');
  } finally {
    await fixture.cleanup();
  }
});

it('rejects symlink escapes, oversized files and repeated asset paths', async () => {
  const fixture = await artifactHarness();
  try {
    await symlink(join(fixture.root, 'module.js'), join(fixture.directory, 'escape'));
    fixture.manifest.bundle = { path: 'escape', sha256: sha256(fixture.bundle) };
    await fixture.save();
    await expect(analyzeArtifacts(fixture.filename, fixture.project, 'snapshot')).rejects.toThrow(
      'escapes',
    );
    await expect(readBounded(join(fixture.root, 'module.js'), 1)).rejects.toThrow('size limit');
    fixture.manifest.bundle = { path: 'main.jsbundle', sha256: sha256(fixture.bundle) };
    const first = fixture.manifest.assets[0];
    if (!first) throw new Error('Missing test asset');
    fixture.manifest.assets.push(first);
    await fixture.save();
    await expect(analyzeArtifacts(fixture.filename, fixture.project, 'snapshot')).rejects.toThrow(
      'more than once',
    );
  } finally {
    await fixture.cleanup();
  }
});

it('flattens indexed Metro maps and leaves unmapped gaps outside module totals', () => {
  const map = JSON.stringify({
    version: 3,
    sections: [
      {
        offset: { line: 0, column: 0 },
        map: { version: 3, sources: ['first.js'], names: [], mappings: 'AAAA' },
      },
      {
        offset: { line: 1, column: 0 },
        map: { version: 3, sources: ['second.js'], names: [], mappings: 'CAAA' },
      },
    ],
  });
  const rows = attributeBundle('a();\nb();\n', map, '/workspace/output.map', '/workspace');
  expect(rows.map((row) => row.bytes)).toEqual([4, 3]);
  expect(rows.map((row) => row.name)).toEqual(['first.js', 'second.js']);
  expect(packageForSource('../node_modules/@scope/example/index.js')).toBe('@scope/example');
});

it('rejects mapping columns beyond the generated code and unknown sources', () => {
  const map = { version: 3, sources: ['first.js'], names: [], mappings: 'UAAA' };
  expect(() => attributeBundle('a', JSON.stringify(map), '/output.map', '/root')).toThrow(
    'columns',
  );
  expect(() =>
    attributeBundle('a', JSON.stringify({ ...map, mappings: 'ACAA' }), '/output.map', '/root'),
  ).toThrow('source');
});

it('retains bytecode totals without claiming JS module attribution', async () => {
  const fixture = await artifactHarness();
  try {
    const binary = Buffer.from([0xc6, 0x1f, 0xbc, 0, 1]);
    await writeFile(join(fixture.directory, 'main.jsbundle'), binary);
    fixture.manifest.bundle.sha256 = sha256(binary);
    fixture.manifest.build.format = 'hermes-bytecode';
    await fixture.save();
    const report = await analyzeArtifacts(fixture.filename, fixture.project, 'bytecode');
    expect(report.snapshot.moduleCount).toBe(0);
    expect(report.snapshot.summary.attribution).toBe('unavailable');
    expect(report.snapshot.summary.unattributedBytes).toBe(binary.length);
  } finally {
    await fixture.cleanup();
  }
});

it('rejects a declared source-map filename mismatch even when its checksum is correct', async () => {
  const fixture = await artifactHarness();
  try {
    const map = JSON.stringify({
      version: 3,
      file: 'other.bundle',
      names: [],
      sources: ['module.js'],
      mappings: 'AAAA',
    });
    await writeFile(join(fixture.directory, 'main.jsbundle.map'), map);
    if (!fixture.manifest.sourceMap) throw new Error('Missing map reference');
    fixture.manifest.sourceMap.sha256 = sha256(map);
    await fixture.save();
    await expect(analyzeArtifacts(fixture.filename, fixture.project, 'mismatch')).rejects.toThrow(
      'filename',
    );
    fixture.manifest.assetCoverage = 'not-provided';
    fixture.manifest.assets = [];
    delete fixture.manifest.sourceMap;
    await fixture.save();
    const report = await analyzeArtifacts(fixture.filename, fixture.project, 'unknown-assets');
    expect(report.snapshot.assetCoverage).toBe('not-provided');
    expect(report.snapshot.summary.shippedAssetBytes).toBeUndefined();
  } finally {
    await fixture.cleanup();
  }
});
