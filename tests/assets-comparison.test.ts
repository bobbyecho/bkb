import { expect, it } from 'vitest';
import { analyzeArtifacts } from '../packages/agent/src/assets/analyze';
import { compareReports, queryReport } from '../packages/agent/src/assets/query';
import { artifactHarness } from './assets-harness';

it('compares added, removed and changed entries without mutating frozen snapshots', async () => {
  const fixture = await artifactHarness();
  try {
    const before = await analyzeArtifacts(fixture.filename, fixture.project, 'before');
    const current = structuredClone(before);
    current.snapshot.id = 'after';
    const first = current.rows[0];
    if (!first) throw new Error('Missing module');
    first.bytes += 10;
    current.rows = current.rows.filter((row) => row.name !== 'two.png');
    current.rows.push({ id: 'new', name: 'new.png', category: 'asset', packageName: '', bytes: 7 });
    const changes = compareReports(current, before);
    expect(changes.find((row) => row.id === first.id)?.deltaBytes).toBe(10);
    expect(changes.find((row) => row.name === 'two.png')).toMatchObject({
      bytes: 0,
      change: 'removed',
      deltaBytes: -16,
    });
    expect(changes.find((row) => row.id === 'new')).toMatchObject({
      change: 'added',
      deltaBytes: 7,
    });
    expect(before.rows[0]?.bytes).toBe(6);
  } finally {
    await fixture.cleanup();
  }
});

it('rejects cross-workspace and incomparable build/configuration snapshots', async () => {
  const fixture = await artifactHarness();
  try {
    const first = await analyzeArtifacts(fixture.filename, fixture.project, 'first');
    for (const field of ['platform', 'buildMode', 'format', 'basis'] as const) {
      const other = structuredClone(first);
      const mismatches = {
        platform: 'ios',
        buildMode: 'development',
        format: 'hermes-bytecode',
        basis: 'gzip-bytes',
      };
      Object.assign(other.snapshot.summary.measurement, { [field]: mismatches[field] });
      expect(() => compareReports(first, other)).toThrow('different');
    }
    const other = structuredClone(first);
    other.snapshot.scope.workspaceId = 'another-worktree';
    expect(() => compareReports(first, other)).toThrow('different');
    other.snapshot.scope.workspaceId = first.snapshot.scope.workspaceId;
    other.snapshot.build.configurationSha256 = 'b'.repeat(64);
    expect(() => compareReports(first, other)).toThrow('different');
  } finally {
    await fixture.cleanup();
  }
});

it('ranks and pages module/package/asset results with stable offsets and bounded replies', async () => {
  const fixture = await artifactHarness();
  try {
    const report = await analyzeArtifacts(fixture.filename, fixture.project, 'snapshot');
    report.rows = Array.from({ length: 105 }, (_, index) => ({
      id: String(index),
      name: 'module-' + index,
      category: 'module',
      bytes: index,
      packageName: 'package',
    }));
    const query = {
      workspaceId: fixture.project.workspaceId,
      snapshotId: 'snapshot',
      mode: 'module' as const,
      search: '',
      offset: 0,
    };
    const first = queryReport(report, query);
    expect(first.rows).toHaveLength(50);
    expect(first.rows[0]?.bytes).toBe(104);
    expect(first.nextOffset).toBe(50);
    const next = queryReport(report, { ...query, offset: first.nextOffset ?? 0 });
    expect(next.rows[0]?.bytes).toBe(54);
    expect(queryReport(report, { ...query, search: 'module-104' }).total).toBe(1);
    expect(() => queryReport(report, { ...query, mode: 'changes' })).toThrow('baseline');
  } finally {
    await fixture.cleanup();
  }
});
