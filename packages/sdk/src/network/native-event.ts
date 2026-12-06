import { property, requestInfo } from './metadata';
import { headerPreview, omitted } from './privacy';
import { NETWORK_ERROR_MAX, NETWORK_MAX_REDIRECTS } from '../../../protocol/src/network-provider';
import type {
  HttpCacheState,
  ImageDetails,
  ImageFormat,
  ImageLibraryId,
  ImageLoad,
  ImageSize,
  NetworkEvent,
  NetworkRedirect,
} from '../../../protocol/src/network-provider';

// The bridge payload is a batch `{ batch: [item, ...] }` of at most this many items. A single
// item object is accepted too, which is what the first native library emitted.
export const NATIVE_BATCH_MAX_ITEMS = 20;
const NATIVE_BODY_REASON = 'Native collector does not read bodies';
const MAX_DIMENSION = 1000000;
const IMAGE_FORMATS: ImageFormat[] = [
  'jpeg',
  'png',
  'gif',
  'webp',
  'avif',
  'heic',
  'bmp',
  'svg',
  'unknown',
];
const LIBRARIES: ImageLibraryId[] = ['fresco', 'glide', 'coil', 'picasso', 'other'];
const CACHE_STATES: HttpCacheState[] = ['network', 'cache', 'conditional'];

export type NativeItem =
  { kind: 'network'; event: NetworkEvent } | { kind: 'image-load'; load: ImageLoad };

// Every field of every item is checked here: the bridge crosses a process boundary. A field
// that is missing or invalid is left out; it is never replaced by zero or a guess.
export function nativeItems(payload: unknown): NativeItem[] {
  const batch = property(payload, 'batch');
  const raw: unknown[] = Array.isArray(batch)
    ? (batch as unknown[]).slice(0, NATIVE_BATCH_MAX_ITEMS)
    : [payload];
  const items: NativeItem[] = [];
  for (const value of raw) {
    try {
      const item = nativeItem(value);
      if (item) items.push(item);
    } catch {
      /* One bad item must not hide the rest of the batch. */
    }
  }
  return items;
}

function nativeItem(value: unknown): NativeItem | undefined {
  if (property(value, 'kind') === 'image-load') {
    const load = nativeImageLoad(value);
    return load ? { kind: 'image-load', load } : undefined;
  }
  const event = nativeNetworkEvent(value);
  return event ? { kind: 'network', event } : undefined;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function nonNegative(value: unknown): number | undefined {
  const number = finiteNumber(value);
  return number !== undefined && number >= 0 ? number : undefined;
}

function nonNegativeInteger(value: unknown): number | undefined {
  const number = nonNegative(value);
  return number !== undefined && Number.isSafeInteger(number) ? number : undefined;
}

function dimension(value: unknown): number | undefined {
  const number = nonNegativeInteger(value);
  return number !== undefined && number > 0 && number <= MAX_DIMENSION ? number : undefined;
}

function text(value: unknown, maxLength: number): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, maxLength) : undefined;
}

function oneOf<T extends string>(value: unknown, allowed: T[]): T | undefined {
  return allowed.find((candidate) => candidate === value);
}

function plainObject(value: unknown): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function nativeNetworkEvent(value: unknown): NetworkEvent | undefined {
  const phase = property(value, 'phase');
  const id = property(value, 'requestId');
  const timestamp = finiteNumber(property(value, 'timestamp'));
  if (
    (phase !== 'start' && phase !== 'end') ||
    typeof id !== 'string' ||
    id.length === 0 ||
    id.length > 256 ||
    timestamp === undefined
  )
    return;
  const requestHeaders = property(value, 'requestHeaders');
  const base = {
    ...requestInfo(property(value, 'method'), property(value, 'url')),
    version: 1 as const,
    requestId: id,
    timestamp,
    transport: 'android-okhttp' as const,
    ...(property(value, 'hint') === 'image' ? { hint: 'image' as const } : {}),
    ...(plainObject(requestHeaders)
      ? { request: { headers: headerPreview(requestHeaders), body: omitted(NATIVE_BODY_REASON) } }
      : {}),
  };
  if (phase === 'start') return { ...base, phase };
  return nativeEnd(value, base);
}

function nativeEnd(
  value: unknown,
  base: Omit<Extract<NetworkEvent, { phase: 'start' }>, 'phase'>,
): NetworkEvent | undefined {
  const outcome = property(value, 'outcome');
  if (outcome !== 'response' && outcome !== 'error' && outcome !== 'abort') return;
  const status = nonNegativeInteger(property(value, 'status'));
  const durationMs = nonNegative(property(value, 'durationMs'));
  const ttfbMs = nonNegative(property(value, 'ttfbMs'));
  const bytes = nonNegativeInteger(property(value, 'bytes'));
  const boundary = oneOf(property(value, 'boundary'), ['headers', 'load']);
  const protocol = text(property(value, 'protocol'), 32);
  const httpCache = oneOf(property(value, 'httpCache'), CACHE_STATES);
  const responseUrl = text(property(value, 'responseUrl'), 2048);
  const redirects = nativeRedirects(property(value, 'redirects'));
  const responseHeaders = property(value, 'responseHeaders');
  const image = nativeImage(property(value, 'image'));
  const error =
    outcome === 'response' ? undefined : text(property(value, 'error'), NETWORK_ERROR_MAX);
  return {
    ...base,
    phase: 'end',
    outcome,
    boundary: boundary ?? (outcome === 'response' ? 'headers' : 'none'),
    ...(status !== undefined && status <= 599 ? { status } : {}),
    ...(durationMs !== undefined ? { durationMs } : {}),
    ...(ttfbMs !== undefined ? { ttfbMs } : {}),
    ...(bytes !== undefined ? { bytes } : {}),
    ...(protocol ? { protocol } : {}),
    ...(httpCache ? { httpCache } : {}),
    ...(redirects.length ? { redirects } : {}),
    ...(image ? { image } : {}),
    ...(error ? { error } : {}),
    response: {
      headers: plainObject(responseHeaders) ? headerPreview(responseHeaders) : {},
      body: omitted(NATIVE_BODY_REASON),
    },
    ...(responseUrl ? { responseUrl } : {}),
    redirected: property(value, 'redirected') === true,
  };
}

function nativeRedirects(value: unknown): NetworkRedirect[] {
  if (!Array.isArray(value)) return [];
  const hops: NetworkRedirect[] = [];
  for (const entry of (value as unknown[]).slice(0, NETWORK_MAX_REDIRECTS)) {
    const url = text(property(entry, 'url'), 2048);
    const status = nonNegativeInteger(property(entry, 'status'));
    if (url && status !== undefined && status <= 599) hops.push({ url, status });
  }
  return hops;
}

function nativeImage(value: unknown): ImageDetails | undefined {
  if (!plainObject(value)) return;
  const mime = text(property(value, 'mime'), 128);
  const format = oneOf(property(value, 'format'), IMAGE_FORMATS);
  const width = dimension(property(value, 'width'));
  const height = dimension(property(value, 'height'));
  const animated = property(value, 'animated');
  const hasAlpha = property(value, 'hasAlpha');
  const details: ImageDetails = {
    ...(mime ? { mime } : {}),
    ...(format ? { format } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(typeof animated === 'boolean' ? { animated } : {}),
    ...(typeof hasAlpha === 'boolean' ? { hasAlpha } : {}),
  };
  return Object.keys(details).length ? details : undefined;
}

function size(value: unknown): ImageSize | undefined {
  const width = dimension(property(value, 'width'));
  const height = dimension(property(value, 'height'));
  return width !== undefined && height !== undefined ? { width, height } : undefined;
}

function nativeImageLoad(value: unknown): ImageLoad | undefined {
  const url = text(property(value, 'url'), 2048);
  const startedAt = finiteNumber(property(value, 'startedAt'));
  const endedAt = finiteNumber(property(value, 'endedAt'));
  const library = property(value, 'library');
  if (!url || startedAt === undefined || endedAt === undefined || endedAt < startedAt) return;
  const version = text(property(library, 'version'), 64);
  const target = size(property(value, 'target'));
  const decodedSize = size(property(value, 'decoded'));
  const decodedBytes = nonNegativeInteger(property(property(value, 'decoded'), 'bytes'));
  const error = text(property(value, 'error'), 512);
  return {
    kind: 'image-load',
    url,
    startedAt,
    endedAt,
    library: {
      id: oneOf(property(library, 'id'), LIBRARIES) ?? 'other',
      ...(version ? { version } : {}),
    },
    ...(target ? { target } : {}),
    ...(decodedSize && decodedBytes !== undefined
      ? { decoded: { ...decodedSize, bytes: decodedBytes } }
      : {}),
    ...(error ? { error } : {}),
  };
}
