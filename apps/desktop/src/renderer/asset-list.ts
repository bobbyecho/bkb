import type { ExplorerEntry } from '@bkb/protocol/asset-explorer';
import { formatBinaryBytes } from './network-body';

// What the Assets view shows: its search, filters, page and selected asset.
export interface ExplorerPresentation {
  search: string;
  // 'largest' or 'smallest' first.
  order: string;
  // A file extension, or 'all'.
  type: string;
  offset: number;
  selectedId: string;
}

// Bytes in the largest fitting unit (B, KB, MB), keeping the sign of a difference.
export function bytesLabel(bytes: number | undefined): string {
  if (bytes === undefined) return 'Unavailable';
  return (bytes < 0 ? '-' : '') + formatBinaryBytes(Math.abs(bytes));
}

// The file extensions present in the bundle, for the File type filter.
export function fileTypes(entries: ExplorerEntry[]): string[] {
  return [...new Set(entries.map((entry) => entry.extension))].sort();
}

// The assets the search and file type keep, by size; assets whose size is unknown come last.
export function visibleAssets(
  entries: ExplorerEntry[],
  state: Pick<ExplorerPresentation, 'search' | 'type' | 'order'>,
): ExplorerEntry[] {
  const search = state.search.toLowerCase();
  const direction = state.order === 'smallest' ? 1 : -1;
  return entries
    .filter(
      (entry) =>
        (state.type === 'all' || entry.extension === state.type) &&
        (entry.name + ' ' + (entry.pathHint ?? '')).toLowerCase().includes(search),
    )
    .sort((left, right) => {
      if (left.measuredBytes === undefined || right.measuredBytes === undefined)
        return (
          Number(left.measuredBytes === undefined) - Number(right.measuredBytes === undefined) ||
          left.name.localeCompare(right.name)
        );
      return (
        direction * (left.measuredBytes - right.measuredBytes) ||
        left.name.localeCompare(right.name)
      );
    });
}
