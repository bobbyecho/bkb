import type { JsonValue } from './wire';
// The SDK imports this file, so it has no dependencies.
// A network event carries the first NETWORK_PREVIEW_BYTES of a text body. A longer text is sent
// once to the agent in `network-body` frames of at most NETWORK_BODY_FRAME_BYTES (encoded frame;
// MAX_FRAME_BYTES is 256 KiB), never as log events.
export const NETWORK_PREVIEW_BYTES = 32 * 1024;
export const NETWORK_BODY_FRAME_BYTES = 192 * 1024;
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
export type NetworkEvent = NetworkRequestInfo & {
  version: 1;
  requestId: string;
  transport: 'fetch' | 'xhr' | 'android-okhttp';
  timestamp: number;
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
      }
  );
