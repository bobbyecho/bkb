import { expect, it } from 'vitest';
import type { RenderCommit } from '../packages/protocol/src/render-rows';
import { renderChangeRows } from '../apps/desktop/src/renderer/render-change-rows';

type Change = RenderCommit['changes'][number];

const change = (patch: Partial<Change>): Change => ({
  category: 'props',
  field: 'title',
  comparison: 'value-changed',
  before: { status: 'available', format: 'javascript-preview', text: '"a"' },
  after: { status: 'available', format: 'javascript-preview', text: '"b"' },
  ...patch,
});

it('names each row by category and field and keeps both previews', () => {
  const [row] = renderChangeRows([change({ category: 'state', field: 'count' })]);
  expect(row).toMatchObject({ id: '0', path: 'state.count', note: 'Value changed' });
  expect(row?.before).toMatchObject({ status: 'available', text: '"a"' });
  expect(row?.after).toMatchObject({ status: 'available', text: '"b"' });
});

it('explains a reference-only change whose previews look equal', () => {
  const [row] = renderChangeRows([change({ comparison: 'reference-only' })]);
  expect(row?.note).toBe('Reference changed; equal visible previews');
});

it('gives every row its own id and passes unavailable values through', () => {
  const rows = renderChangeRows([
    change({ after: { status: 'unavailable', reason: 'Accessor or missing field' } }),
    change({ field: 'other', before: { status: 'omitted', reason: 'too large' } }),
  ]);
  expect(rows.map((row) => row.id)).toEqual(['0', '1']);
  expect(rows[0]?.after).toEqual({ status: 'unavailable', reason: 'Accessor or missing field' });
  expect(rows[1]?.before).toEqual({ status: 'omitted', reason: 'too large' });
});

it('returns no rows when nothing changed', () => {
  expect(renderChangeRows([])).toEqual([]);
});
