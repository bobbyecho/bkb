import type { ImageDetails, ImageLoad, NetworkRow } from '@bkb/protocol';
import { formatBytes } from './network-body';
import { rowSizeBytes } from './network-filter';

// Android's default bitmap config (ARGB_8888) keeps 4 bytes per pixel. Other configs, mipmaps
// and a library's own downsampling change the real figure, which is why the estimate is
// labelled as one and replaced by the library's measurement when there is one.
const DECODED_BYTES_PER_PIXEL = 4;

export interface Size {
  width: number;
  height: number;
}

export interface ImageFactRow {
  label: string;
  value: string;
  // Says what the number measures, shown beside it.
  note?: string;
}

const FORMAT_LABELS: Record<NonNullable<ImageDetails['format']>, string> = {
  jpeg: 'JPEG',
  png: 'PNG',
  gif: 'GIF',
  webp: 'WebP',
  avif: 'AVIF',
  heic: 'HEIC',
  bmp: 'BMP',
  svg: 'SVG',
  unknown: 'Unknown format',
};

const LIBRARY_NAMES: Record<ImageLoad['library']['id'], string> = {
  fresco: 'Fresco',
  glide: 'Glide',
  coil: 'Coil',
  picasso: 'Picasso',
  other: 'Image library',
};

export function sizeText(size: Size): string {
  return size.width + ' x ' + size.height + ' px';
}

// Memory the decoded bitmap takes if it is kept at its natural size: width x height x 4 bytes.
export function estimateDecodedBytes(natural: Size): number {
  return natural.width * natural.height * DECODED_BYTES_PER_PIXEL;
}

// How much larger the file's natural size is than the size it is shown at, per side (the larger
// of the two ratios, so a stretched image still counts) and in pixels. Undefined when either
// size is missing or empty.
export function oversizeRatio(
  natural: Size,
  shown: Size,
): { linear: number; pixels: number } | undefined {
  if (natural.width <= 0 || natural.height <= 0 || shown.width <= 0 || shown.height <= 0)
    return undefined;
  const linear = Math.max(natural.width / shown.width, natural.height / shown.height);
  const pixels = (natural.width * natural.height) / (shown.width * shown.height);
  return { linear, pixels };
}

// "1 h", "90 s", "2 days": whole units, rounded, for a cache lifetime.
export function formatSeconds(seconds: number): string {
  if (seconds < 120) return Math.round(seconds) + ' s';
  if (seconds < 3600) return Math.round(seconds / 60) + ' min';
  if (seconds < 172800) return trimmed(seconds / 3600) + ' h';
  return trimmed(seconds / 86400) + ' days';
}

function trimmed(value: number): string {
  return value.toFixed(1).replace(/\.0$/, '');
}

function header(headers: Record<string, string> | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  return key === undefined ? undefined : headers[key];
}

function maxAgeSeconds(cacheControl: string): number | undefined {
  const match = /(?:^|[\s,])max-age\s*=\s*"?(\d+)"?/i.exec(cacheControl);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

// What the response headers say about caching, as sent. It reads Cache-Control, ETag,
// Last-Modified, Expires and Age only; it assumes a private browser-style cache and ignores
// s-maxage, so the lifetime is max-age as given, not reduced by Age. It is the server's
// policy, not proof that anything was cached.
export function cachePolicySummary(headers: Record<string, string> | undefined): string {
  const cacheControl = header(headers, 'cache-control');
  const parts: string[] = [];
  if (cacheControl) parts.push('Cache-Control ' + cacheControl);
  const etag = header(headers, 'etag');
  if (etag) parts.push('ETag ' + etag);
  const lastModified = header(headers, 'last-modified');
  if (lastModified) parts.push('Last-Modified ' + lastModified);
  const expires = header(headers, 'expires');
  if (expires && !cacheControl) parts.push('Expires ' + expires);
  const age = header(headers, 'age');
  if (age && /^\d+$/.test(age)) parts.push('Age ' + formatSeconds(Number(age)));
  if (!parts.length) return 'None (no cache headers)';
  if (/\bno-store\b/i.test(cacheControl ?? '')) parts.push('not stored');
  else if (/\bno-cache\b/i.test(cacheControl ?? '')) parts.push('revalidated on every use');
  else {
    const maxAge = cacheControl === undefined ? undefined : maxAgeSeconds(cacheControl);
    if (maxAge !== undefined) parts.push('cacheable for ' + formatSeconds(maxAge));
  }
  return parts.join('; ');
}

function naturalSize(image: ImageDetails | undefined): Size | undefined {
  return image?.width !== undefined && image.height !== undefined
    ? { width: image.width, height: image.height }
    : undefined;
}

function yesNo(value: boolean | undefined): string | undefined {
  return value === undefined ? undefined : value ? 'Yes' : 'No';
}

function formatRow(row: NetworkRow): ImageFactRow {
  const image = row.end?.image;
  if (image?.format !== undefined)
    return {
      label: 'Format',
      value: FORMAT_LABELS[image.format],
      ...(image.mime ? { note: image.mime } : {}),
    };
  const contentType = header(row.end?.response?.headers, 'content-type');
  if (contentType)
    return { label: 'Format', value: contentType, note: 'from the content-type header' };
  return { label: 'Format', value: 'Unavailable' };
}

function memoryRow(row: NetworkRow, natural: Size | undefined): ImageFactRow | undefined {
  const measured = row.load?.decoded;
  if (measured)
    return {
      label: 'Decoded in memory',
      value: formatBytes(measured.bytes),
      note: 'measured by ' + LIBRARY_NAMES[row.load?.library.id ?? 'other'],
    };
  if (!natural) return undefined;
  return {
    label: 'Decoded in memory',
    value: '~' + formatBytes(estimateDecodedBytes(natural)),
    note: 'estimate: width x height x 4',
  };
}

function shownRows(row: NetworkRow, natural: Size | undefined): ImageFactRow[] {
  const target = row.load?.target;
  if (!target || !row.load) return [];
  const rows: ImageFactRow[] = [
    {
      label: 'Shown at',
      value: sizeText(target),
      note: 'reported by ' + LIBRARY_NAMES[row.load.library.id],
    },
  ];
  const ratio = natural ? oversizeRatio(natural, target) : undefined;
  if (ratio && ratio.linear >= 1.1)
    rows.push({
      label: 'Oversize',
      value: trimmed(ratio.linear) + 'x',
      note: 'decodes ' + trimmed(ratio.pixels) + 'x the pixels shown',
    });
  return rows;
}

function transferRows(row: NetworkRow): ImageFactRow[] {
  const end = row.end;
  if (!end) return [];
  const served = { network: 'Network', cache: 'HTTP cache', conditional: 'Not modified' };
  const rows: ImageFactRow[] = [];
  if (end.httpCache) rows.push({ label: 'Served from', value: served[end.httpCache] });
  rows.push({
    label: 'Cache policy',
    value: cachePolicySummary(end.response?.headers),
    note: 'from the response headers',
  });
  if (end.protocol) rows.push({ label: 'Protocol', value: end.protocol });
  if (end.redirects?.length)
    rows.push({
      label: 'Redirects',
      value: end.redirects.map((hop) => hop.status + ' ' + hop.url).join('; '),
    });
  else if (end.redirected)
    rows.push({ label: 'Redirects', value: 'Yes', note: 'hops not recorded' });
  return rows;
}

function timingRows(row: NetworkRow): ImageFactRow[] {
  const end = row.end;
  if (!end) return [];
  const toHeaders = end.ttfbMs ?? (end.boundary === 'headers' ? end.durationMs : undefined);
  const toLastByte = end.boundary === 'load' ? end.durationMs : undefined;
  const text = (value: number | undefined): string =>
    value === undefined ? 'Unavailable' : value.toFixed(1) + ' ms';
  return [
    { label: 'Time to headers', value: text(toHeaders), note: 'request sent to response headers' },
    {
      label: 'Time to last byte',
      value: text(toLastByte),
      note: 'request start to last body byte',
    },
  ];
}

// The facts the image block shows, in reading order. A fact that is unknown is either listed as
// "Unavailable" (format, natural size and file size, which an image row is expected to have) or
// left out; an unknown value is never shown as zero.
export function imageFactRows(row: NetworkRow): ImageFactRow[] {
  const image = row.end?.image;
  const natural = naturalSize(image);
  const size = rowSizeBytes(row);
  const rows: ImageFactRow[] = [
    formatRow(row),
    {
      label: 'Natural size',
      value: natural ? sizeText(natural) : 'Unavailable',
      ...(natural ? { note: 'from the file header' } : {}),
    },
  ];
  const animated = yesNo(image?.animated);
  if (animated) rows.push({ label: 'Animated', value: animated });
  const alpha = yesNo(image?.hasAlpha);
  if (alpha) rows.push({ label: 'Alpha', value: alpha });
  rows.push({
    label: 'File size',
    value: size === undefined ? 'Unavailable' : formatBytes(size),
    ...(size === undefined ? {} : { note: 'bytes the app read, not the wire size' }),
  });
  const memory = memoryRow(row, natural);
  if (memory) rows.push(memory);
  rows.push(...shownRows(row, natural));
  if (row.load)
    rows.push({
      label: 'Library',
      value:
        LIBRARY_NAMES[row.load.library.id] +
        (row.load.library.version ? ' ' + row.load.library.version : ''),
    });
  if (row.load?.error) rows.push({ label: 'Library error', value: row.load.error });
  rows.push(...transferRows(row), ...timingRows(row));
  return rows;
}

const ADAPTER_NAME = /^(fresco|glide|coil|picasso)\b/i;

// The coverage entries that describe an image library adapter ("Fresco 2.5.0", "Glide 5.0.5"),
// matched by the library name the entry starts with.
export function adapterCoverage<T extends { api: string; reason: string }>(
  entries: T[] | undefined,
): T[] {
  return (entries ?? []).filter((entry) => ADAPTER_NAME.test(entry.api));
}
