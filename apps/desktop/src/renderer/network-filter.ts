import { isImageRow } from '@bkb/protocol';
import type { NetworkRow } from '@bkb/protocol';

export type NetworkKind = 'all' | 'fetch' | 'image';
export type NetworkSort = 'chronological' | 'slowest' | 'largest';

export interface NetworkFilter {
  query: string;
  status: 'all' | 'errors';
  kind: NetworkKind;
  sort: NetworkSort;
}

export const DEFAULT_NETWORK_FILTER: NetworkFilter = {
  query: '',
  status: 'all',
  kind: 'all',
  sort: 'chronological',
};

// Fetch/XHR is the transport the app's JavaScript used, as in Chrome's Network panel: an image
// fetched through `fetch` stays in it. Native requests (OkHttp) belong to All and, when they
// load an image, to Image. A row can be in both Fetch/XHR and Image.
export function isFetchRow(row: NetworkRow): boolean {
  const { transport } = row.start ?? row.latest;
  return transport === 'fetch' || transport === 'xhr';
}

// What each type segment would show, counted over every row the runtime reported: the search,
// the status filter and the sort do not change these numbers.
export function countKinds(rows: NetworkRow[]): Record<NetworkKind, number> {
  const counts: Record<NetworkKind, number> = { all: rows.length, fetch: 0, image: 0 };
  for (const row of rows) {
    if (isFetchRow(row)) counts.fetch += 1;
    if (isImageRow(row)) counts.image += 1;
  }
  return counts;
}

// Body bytes of the response when known: the text body's full size (JavaScript capture), else
// the bytes a native collector counted. Unknown is undefined, never zero. It is what the app
// read, not the wire size of a compressed response.
export function rowSizeBytes(row: NetworkRow): number | undefined {
  return row.end?.response?.body.size ?? row.end?.bytes;
}

function matchesKind(row: NetworkRow, kind: NetworkKind): boolean {
  if (kind === 'fetch') return isFetchRow(row);
  return kind === 'image' ? isImageRow(row) : true;
}

// A request that failed or got an error status (4xx, 5xx), which Chrome draws in red.
export function isFailure(row: NetworkRow): boolean {
  return !!row.end && (row.end.outcome !== 'response' || (row.end.status ?? 0) >= 400);
}

function matchesFilter(row: NetworkRow, filter: NetworkFilter): boolean {
  const event = row.start ?? row.latest;
  return (
    (event.method + ' ' + event.url).toLowerCase().includes(filter.query.toLowerCase()) &&
    (filter.status === 'all' || isFailure(row)) &&
    matchesKind(row, filter.kind)
  );
}

// `rows` come newest first. Chronological lists read oldest to newest, the other sorts put the
// largest value first and rows without a value last.
export function filterRows(rows: NetworkRow[], filter: NetworkFilter): NetworkRow[] {
  const matching = rows.filter((row) => matchesFilter(row, filter));
  if (filter.sort === 'slowest')
    return matching.sort((a, b) => (b.end?.durationMs ?? -1) - (a.end?.durationMs ?? -1));
  if (filter.sort === 'largest')
    return matching.sort((a, b) => (rowSizeBytes(b) ?? -1) - (rowSizeBytes(a) ?? -1));
  return matching.reverse();
}
