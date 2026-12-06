import type { NetworkBody, NetworkBodyReply, NetworkBodyRequest } from '@bkb/protocol';

export interface KeyValue {
  key: string;
  value: string;
}

// The address without its scheme (host and path, the part a reader looks for) and the query
// string with its fragment, shown on a line of its own.
export function splitUrl(url: string): { address: string; query: string } {
  const withoutScheme = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  const start = withoutScheme.search(/[?#]/);
  if (start < 0) return { address: withoutScheme, query: '' };
  return { address: withoutScheme.slice(0, start), query: withoutScheme.slice(start) };
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return text;
  }
}

// The URL's query parameters, decoded, in their order (a name can repeat).
export function queryParameters(url: string): KeyValue[] {
  const start = url.indexOf('?');
  if (start < 0) return [];
  const end = url.indexOf('#', start);
  const query = url.slice(start + 1, end < 0 ? undefined : end);
  return query
    .split('&')
    .filter((pair) => pair.length > 0)
    .map((pair) => {
      const separator = pair.indexOf('=');
      return separator < 0
        ? { key: decode(pair), value: '' }
        : { key: decode(pair.slice(0, separator)), value: decode(pair.slice(separator + 1)) };
    });
}

// JSON text pretty printed with two spaces, or undefined when it is not an object or array.
export function prettyJson(text: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === 'object'
      ? JSON.stringify(parsed, null, 2)
      : undefined;
  } catch {
    return undefined;
  }
}

// Whether Copy offers JSON: the content type says so, or the text is (or starts like) JSON.
export function isJsonBody(body: NetworkBody | undefined, contentType: string): boolean {
  if (body?.state !== 'captured' || body.value === undefined) return false;
  if (typeof body.value !== 'string') return true;
  if (/\bjson\b|\+json/i.test(contentType)) return true;
  if (body.truncated) return /^\s*[[{]/.test(body.value);
  return prettyJson(body.value) !== undefined;
}

// The text the body box shows: complete JSON pretty printed, anything else as received.
export function bodyDisplayText(body: NetworkBody): string {
  if (body.value === undefined) return '';
  if (typeof body.value !== 'string') return JSON.stringify(body.value, null, 2);
  if (body.truncated) return body.value;
  return prettyJson(body.value) ?? body.value;
}

export function utf8Size(text: string): number {
  return new TextEncoder().encode(text).length;
}

// The full size the app reported, or the size of the preview from SDKs that sent none.
export function bodySize(body: NetworkBody): number {
  if (body.size !== undefined) return body.size;
  if (body.value === undefined) return 0;
  return utf8Size(typeof body.value === 'string' ? body.value : JSON.stringify(body.value));
}

// Chrome's units, used by Network: powers of 1000 and `kB`, one decimal below 100 and none from
// there (0.0 kB, 25.5 kB, 789 kB, 2.1 MB).
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return bytes + ' B';
  const units = ['kB', 'MB', 'GB'];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 999.5 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return (value < 99.95 ? value.toFixed(1) : String(Math.round(value))) + ' ' + units[unit];
}

// Powers of 1024 and `KB`, with no trailing `.0`. Assets and the Console keep these units; they
// do not follow Network's.
export function formatBinaryBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return (
    (value < 10 ? value.toFixed(1).replace(/\.0$/, '') : String(Math.round(value))) +
    ' ' +
    units[unit]
  );
}

// Reads a full body from the agent part by part and joins the parts.
export async function readFullBody(
  readPart: (request: NetworkBodyRequest) => Promise<NetworkBodyReply>,
  request: Omit<NetworkBodyRequest, 'offset'>,
): Promise<string> {
  const parts: string[] = [];
  let offset = 0;
  for (;;) {
    const reply = await readPart({ ...request, offset });
    parts.push(reply.text);
    offset += reply.text.length;
    if (reply.done) return parts.join('');
    if (!reply.text.length) throw new Error('The agent returned an empty part of the body.');
  }
}
