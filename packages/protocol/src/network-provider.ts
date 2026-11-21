import type { JsonValue } from './wire';
export interface NetworkBody {
  state: 'captured' | 'omitted';
  reason: string;
  value?: JsonValue | undefined;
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
