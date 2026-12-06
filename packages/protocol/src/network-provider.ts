import type { JsonValue } from './wire';
// The SDK imports this file, so it has no dependencies.
// A network event carries the first NETWORK_PREVIEW_BYTES of a text body. A longer text is sent
// once to the agent in `network-body` frames of at most NETWORK_BODY_FRAME_BYTES (encoded frame;
// MAX_FRAME_BYTES is 256 KiB), never as log events.
export const NETWORK_PREVIEW_BYTES = 32 * 1024;
export const NETWORK_BODY_FRAME_BYTES = 192 * 1024;
// Header limits shared by the JavaScript hook, the native bridge and the wire schema: a request
// or response keeps at most this many headers, names cut to 128 and values to 256 characters.
export const NETWORK_MAX_HEADERS = 32;
export const NETWORK_HEADER_NAME_MAX = 128;
export const NETWORK_HEADER_VALUE_MAX = 256;
// Characters kept from the platform's failure message of a request.
export const NETWORK_ERROR_MAX = 512;
// Redirect hops one native event may list.
export const NETWORK_MAX_REDIRECTS = 10;
// A captured text body carries its first 32 KB as `value` (raw text, not parsed). When the full
// text is longer, `truncated` is true and the SDK sends the full text once to the agent under
// `bodyId` (see network-bodies.ts). Older SDKs sent a serialized JSON value instead of text.
export interface NetworkBody {
  state: 'captured' | 'omitted';
  reason: string;
  value?: JsonValue | undefined;
  // UTF-8 bytes of the full text.
  size?: number | undefined;
  truncated?: boolean | undefined;
  bodyId?: string | undefined;
}
export interface NetworkData {
  headers: Record<string, string>;
  body: NetworkBody;
}
export interface NetworkRequestInfo {
  method: string;
  url: string;
  request?: NetworkData | undefined;
}
export type NetworkOutcome = 'response' | 'error' | 'abort' | 'timeout' | 'interrupted';
export type ImageFormat =
  'jpeg' | 'png' | 'gif' | 'webp' | 'avif' | 'heic' | 'bmp' | 'svg' | 'unknown';
// What a native collector read from the first bytes of an image body. Every field is optional:
// one that is unknown is absent, never zero.
export interface ImageDetails {
  mime?: string | undefined;
  format?: ImageFormat | undefined;
  // Natural size from the file header.
  width?: number | undefined;
  height?: number | undefined;
  animated?: boolean | undefined;
  hasAlpha?: boolean | undefined;
}
export interface NetworkRedirect {
  url: string;
  status: number;
}
export type HttpCacheState = 'network' | 'cache' | 'conditional';
export type NetworkEvent = NetworkRequestInfo & {
  version: 1;
  requestId: string;
  transport: 'fetch' | 'xhr' | 'android-okhttp';
  timestamp: number;
  // The capture knew at the start that this request loads an image.
  hint?: 'image' | undefined;
} & (
    | { phase: 'start' }
    | {
        phase: 'end';
        outcome: NetworkOutcome;
        boundary: 'headers' | 'load' | 'none';
        status?: number | undefined;
        durationMs?: number | undefined;
        response?: NetworkData | undefined;
        responseUrl?: string | undefined;
        redirected?: boolean | undefined;
        // Body bytes the app read; not the wire size when the server compressed the body.
        bytes?: number | undefined;
        // Request sent to response headers. `durationMs` is the whole request when boundary is 'load'.
        ttfbMs?: number | undefined;
        protocol?: string | undefined;
        redirects?: NetworkRedirect[] | undefined;
        httpCache?: HttpCacheState | undefined;
        image?: ImageDetails | undefined;
        // Why a request without a response failed, as the platform said it (for example
        // `Unable to resolve host "api.example.com"`). At most NETWORK_ERROR_MAX characters.
        error?: string | undefined;
      }
  );
export type ImageLibraryId = 'fresco' | 'glide' | 'coil' | 'picasso' | 'other';
export interface ImageSize {
  width: number;
  height: number;
}
// A load an image library reported. It never makes a row: the join in `networkRows` attaches it
// to the HTTP row of the same URL, and counts it when no row matches.
export interface ImageLoad {
  kind: 'image-load';
  url: string;
  startedAt: number;
  endedAt: number;
  library: { id: ImageLibraryId; version?: string | undefined };
  // The size the image was loaded for, when the library knew it.
  target?: ImageSize | undefined;
  // The bitmap that was decoded, with its real memory size.
  decoded?: (ImageSize & { bytes: number }) | undefined;
  error?: string | undefined;
}
export interface NetworkRow {
  id: string;
  start?: Extract<NetworkEvent, { phase: 'start' }>;
  end?: Extract<NetworkEvent, { phase: 'end' }>;
  latest: NetworkEvent;
  status: string;
  // The image library's report for this request, when one matched (decision D8).
  load?: ImageLoad;
}
