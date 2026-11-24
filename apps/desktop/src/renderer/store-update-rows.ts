import type { StoreUpdatePayload } from '@bkb/protocol/diagnostics';
import type { DiffRow } from './ui/diff-row';

// The changed paths of one store update as ValueDiff rows. The note says, in words, whether the
// path was added, removed or changed.
export function storeUpdateRows(update: StoreUpdatePayload): DiffRow[] {
  return update.changes.map((change, index) => ({
    id: String(index),
    path: change.path || 'state',
    note: change.kind === 'added' ? 'Added' : change.kind === 'removed' ? 'Removed' : 'Changed',
    before: change.before,
    after: change.after,
  }));
}

// Time of day with milliseconds, 24-hour, so rows align and sort by eye.
export function formatUpdateTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0');
  return (
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes()) +
    ':' +
    pad(date.getSeconds()) +
    '.' +
    pad(date.getMilliseconds(), 3)
  );
}

// The store updates that match the search text, which is compared with the store, the action and
// every changed path.
export function matchesUpdate(update: StoreUpdatePayload, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [update.store, update.action, ...update.changes.map((change) => change.path)];
  return haystack.some((text) => text.toLowerCase().includes(needle));
}
