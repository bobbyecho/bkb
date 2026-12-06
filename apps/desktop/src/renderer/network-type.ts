import type { NetworkRow } from '@bkb/protocol';

function headerValue(headers: Record<string, string> | undefined, name: string): string {
  if (!headers) return '';
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  return key === undefined ? '' : (headers[key] ?? '');
}

// `image/svg+xml; charset=utf-8` reads `svg`, `application/json` reads `json`.
function mimeSubtype(contentType: string): string {
  const mime = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  const subtype = mime.split('/')[1]?.split('+', 1)[0];
  return subtype || '';
}

// The Type column. A request the app's JavaScript made is named after the API it called, as
// Chrome does (an image loaded through `fetch` is `fetch`). A native request is named after
// what it returned: the image format, else the response's MIME subtype.
export function requestType(row: NetworkRow): string {
  const event = row.start ?? row.latest;
  if (event.transport === 'fetch' || event.transport === 'xhr') return event.transport;
  const end = row.end;
  if (!end) return '-';
  const format = end.image?.format;
  if (format && format !== 'unknown') return format;
  const subtype = mimeSubtype(
    end.image?.mime ?? headerValue(end.response?.headers, 'content-type'),
  );
  return subtype || (row.load || end.image ? 'image' : 'other');
}
