import type { RenderCommit } from '@bkb/protocol';
import type { DiffRow } from './ui/diff-row';

// The re-render changes of one commit as ValueDiff rows. A change whose visible previews are
// equal still counts, because the reference changed; the note says so.
export function renderChangeRows(changes: RenderCommit['changes']): DiffRow[] {
  return changes.map((change, index) => ({
    id: String(index),
    path: change.category + '.' + change.field,
    note:
      change.comparison === 'reference-only'
        ? 'Reference changed; equal visible previews'
        : 'Value changed',
    before: change.before,
    after: change.after,
  }));
}
