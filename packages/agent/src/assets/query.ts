import type { AssetPage, AssetQuery, AssetReport, AssetRow } from '@bkb/protocol/assets-workbench';
import { getAssetComparisonProblem } from '@bkb/protocol/assets-workbench';

export function compareReports(current: AssetReport, baseline: AssetReport): AssetRow[] {
  const first = current.snapshot;
  const second = baseline.snapshot;
  const problem = getAssetComparisonProblem(first, second);
  if (problem) throw new Error(problem);
  const previous = new Map(baseline.rows.map((row) => [row.id, row]));
  const rows: AssetRow[] = current.rows.map((row) => {
    const old = previous.get(row.id);
    previous.delete(row.id);
    const deltaBytes = row.bytes - (old?.bytes ?? 0);
    return {
      ...row,
      deltaBytes,
      change: !old
        ? 'added'
        : deltaBytes !== 0 || row.sha256 !== old.sha256 || row.source?.sha256 !== old.source?.sha256
          ? 'changed'
          : 'unchanged',
    };
  });
  for (const old of previous.values())
    rows.push({ ...old, bytes: 0, deltaBytes: -old.bytes, change: 'removed', source: undefined });
  return rows;
}
export function queryReport(
  report: AssetReport,
  input: AssetQuery,
  baseline?: AssetReport,
): AssetPage {
  const rows = baseline ? compareReports(report, baseline) : report.rows;
  if (input.mode === 'changes' && !baseline)
    throw new Error('Choose a baseline snapshot for changes.');
  const search = input.search.toLowerCase();
  const matching = rows.filter(
    (row) =>
      (input.mode === 'changes'
        ? row.category !== 'package' && row.change !== 'unchanged'
        : row.category === input.mode) &&
      `${row.name} ${row.packageName}`.toLowerCase().includes(search),
  );
  matching.sort((a, b) =>
    baseline
      ? Math.abs(b.deltaBytes ?? 0) - Math.abs(a.deltaBytes ?? 0) ||
        b.bytes - a.bytes ||
        a.name.localeCompare(b.name)
      : b.bytes - a.bytes || a.name.localeCompare(b.name),
  );
  const page: AssetRow[] = [];
  let bytes = 0;
  for (const row of matching.slice(input.offset, input.offset + 50)) {
    const size = Buffer.byteLength(JSON.stringify(row));
    if (bytes + size > 200000) break;
    page.push(row);
    bytes += size;
  }
  const next = input.offset + page.length;
  return {
    rows: page,
    total: matching.length,
    ...(next < matching.length ? { nextOffset: next } : {}),
  };
}
