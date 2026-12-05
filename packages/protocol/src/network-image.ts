import type { ImageLoad, NetworkRow } from './network-provider';

const IMAGE_EXTENSION = /\.(?:png|jpe?g|gif|webp|avif|heic|heif|bmp|svg|ico)$/i;

function headerValue(
  headers: Record<string, string> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  for (const key of Object.keys(headers)) if (key.toLowerCase() === name) return headers[key];
  return undefined;
}

function startsWithImageType(value: string | undefined): boolean {
  return value !== undefined && value.trim().toLowerCase().startsWith('image/');
}

// The path of an absolute URL without its query and fragment, or of anything else as given.
function urlPath(url: string): string {
  const withoutQuery = url.split(/[?#]/, 1)[0] ?? '';
  const afterHost = /^[a-z][a-z0-9+.-]*:\/\/[^/]*(.*)$/i.exec(withoutQuery);
  return afterHost ? (afterHost[1] ?? '') : withoutQuery;
}

// Whether a row is an image request, decided by the first rule that holds (decision D1):
// 1. the capture marked it: `hint: 'image'` on either event, image details on the end event, or
//    an image library reported the load (a dev server may answer an image without a content type);
// 2. the response `content-type` starts with `image/`;
// 3. the request `accept` starts with `image/` (so an image URL that answers with an error page
//    stays an image row);
// 4. only while no response exists and the request names no `accept`: the URL path ends in an
//    image extension.
// Transport is not part of the rule: a `fetch` that returns an image is an image row.
export function isImageRow(row: Pick<NetworkRow, 'start' | 'end' | 'latest' | 'load'>): boolean {
  if (row.load !== undefined) return true;
  if (row.start?.hint === 'image' || row.end?.hint === 'image' || row.end?.image !== undefined)
    return true;
  if (startsWithImageType(headerValue(row.end?.response?.headers, 'content-type'))) return true;
  const requestHeaders = row.start?.request?.headers ?? row.end?.request?.headers;
  const accept = headerValue(requestHeaders, 'accept');
  if (startsWithImageType(accept)) return true;
  if (row.end || accept !== undefined) return false;
  return IMAGE_EXTENSION.test(urlPath(requestUrl(row)));
}

// When the row's request was running, in epoch milliseconds. A row without an end is still
// open, so its span has no upper bound; a row without a start (partial history) begins one
// duration before its end, or at its end when no duration is known.
function rowSpan(row: NetworkRow): { from: number; to: number } {
  if (row.start) return { from: row.start.timestamp, to: row.end?.timestamp ?? Infinity };
  const end = (row.end ?? row.latest).timestamp;
  return { from: end - (row.end?.durationMs ?? 0), to: end };
}

function requestUrl(row: Pick<NetworkRow, 'start' | 'latest'>): string {
  return (row.start ?? row.latest).url;
}

// Attaches each image library report to one HTTP row of the same URL (decision D8). The match
// is exact URL equality plus overlapping time spans; when several rows qualify, the earliest
// one that no other report claimed wins. A report with no row (a memory or disk cache hit, or
// a client without BKB's interceptor) is dropped, and the number dropped is returned.
export function attachImageLoads(rows: NetworkRow[], loads: ImageLoad[]): number {
  const ordered = [...loads].sort((left, right) => left.startedAt - right.startedAt);
  const spans = new Map(rows.map((row) => [row, rowSpan(row)]));
  let unmatched = 0;
  for (const load of ordered) {
    let match: NetworkRow | undefined;
    for (const row of rows) {
      const span = spans.get(row);
      if (row.load || !span || requestUrl(row) !== load.url) continue;
      if (load.startedAt > span.to || load.endedAt < span.from) continue;
      if (!match || span.from < (spans.get(match)?.from ?? Infinity)) match = row;
    }
    if (match) match.load = load;
    else unmatched += 1;
  }
  return unmatched;
}
