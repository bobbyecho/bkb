import { isImageRow } from '@bkb/protocol';
import type { NetworkRow } from '@bkb/protocol';

export type NetworkKind = 'all' | 'fetch' | 'image';
// Oldest first reads like a log and follows the newest request; it is the default.
export type NetworkOrder = 'oldest-first' | 'newest-first';

export interface NetworkFilter {
  query: string;
  kind: NetworkKind;
  order: NetworkOrder;
}

export const DEFAULT_NETWORK_FILTER: NetworkFilter = {
  query: '',
  kind: 'all',
  order: 'oldest-first',
};

// Requests to the Metro the app loaded its bundle from, other than its assets: React Native's
// developer tools make them (LogBox's `/symbolicate`, `/logs`, `/open-stack-frame`), not the app.
// Assets stay, because `<Image source={require(…)}>` loads them from Metro in a development build.
export function isDevServerRow(row: NetworkRow, bundleOrigin: string | undefined): boolean {
  if (!bundleOrigin) return false;
  try {
    const url = new URL((row.start ?? row.latest).url);
    return url.origin === new URL(bundleOrigin).origin && !url.pathname.startsWith('/assets/');
  } catch {
    return false;
  }
}

// Fetch/XHR is the transport the app's JavaScript used, as in Chrome's Network panel: an image
// fetched through `fetch` stays in it. Native requests (OkHttp) belong to All and, when they
// load an image, to Image. A row can be in both Fetch/XHR and Image.
export function isFetchRow(row: NetworkRow): boolean {
  const { transport } = row.start ?? row.latest;
  return transport === 'fetch' || transport === 'xhr';
}

// What each type segment would show, counted over every listed row: the search and the order do
// not change these numbers.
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
    matchesKind(row, filter.kind)
  );
}

// `rows` come newest first.
export function filterRows(rows: NetworkRow[], filter: NetworkFilter): NetworkRow[] {
  const matching = rows.filter((row) => matchesFilter(row, filter));
  return filter.order === 'oldest-first' ? matching.reverse() : matching;
}
