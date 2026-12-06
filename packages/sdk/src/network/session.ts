import { createId } from '../types';
import { responseData, responseLocation } from './response';
import type {
  NetworkEvent,
  NetworkOutcome,
  NetworkRequestInfo,
} from '../../../protocol/src/network-provider';
export interface RequestRecord {
  id: string;
  transport: 'fetch' | 'xhr';
  info: NetworkRequestInfo;
  settled: boolean;
  started: number;
  cleanup?: (() => void) | undefined;
}
export class NetworkSession {
  active = true;
  fetchDepth = 0;
  private delivering = false;
  private readonly pending = new Set<RequestRecord>();
  private readonly queue: NetworkEvent[] = [];
  dropped = 0;
  constructor(private readonly receive: (event: NetworkEvent) => void) {}
  get muted(): boolean {
    return !this.active || this.delivering || this.fetchDepth > 0;
  }
  start(transport: 'fetch' | 'xhr', info: NetworkRequestInfo): RequestRecord | undefined {
    if (this.muted) return;
    if (this.pending.size >= 128) {
      this.dropped++;
      return;
    }
    try {
      const timestamp = Date.now();
      const record: RequestRecord = {
        id: createId(),
        transport,
        info,
        settled: false,
        started: clock(),
      };
      this.pending.add(record);
      this.emit({
        ...info,
        version: 1,
        requestId: record.id,
        transport,
        timestamp,
        phase: 'start',
      });
      return record;
    } catch {
      this.dropped++;
      return;
    }
  }
  // Ends a request that got no response, with the platform's reason when it gave one.
  fail(
    record: RequestRecord | undefined,
    outcome: Exclude<NetworkOutcome, 'response'>,
    error: string | undefined,
  ): void {
    this.finish(record, outcome, undefined, undefined, error);
  }
  finish(
    record: RequestRecord | undefined,
    outcome: NetworkOutcome,
    status?: number,
    response?: unknown,
    error?: string,
  ): void {
    if (!record || record.settled) return;
    record.settled = true;
    this.pending.delete(record);
    const cleanup = record.cleanup;
    record.cleanup = undefined;
    try {
      cleanup?.();
    } catch {
      this.dropped++;
    }
    try {
      this.emit({
        ...withoutRequestPreview(record.info),
        version: 1,
        requestId: record.id,
        transport: record.transport,
        timestamp: Date.now(),
        phase: 'end',
        outcome,
        durationMs: Math.max(0, clock() - record.started),
        boundary:
          outcome !== 'response' ? 'none' : record.transport === 'fetch' ? 'headers' : 'load',
        ...(status === undefined ? {} : { status }),
        ...(error === undefined ? {} : { error }),
        ...(response === undefined
          ? {}
          : {
              response: responseData(response, record.transport === 'xhr'),
              ...responseLocation(response),
            }),
      });
    } catch {
      this.dropped++;
    }
  }
  dispose(): void {
    if (!this.active) return;
    this.active = false;
    for (const record of [...this.pending]) this.finish(record, 'interrupted');
  }
  private emit(event: NetworkEvent): void {
    if (this.queue.length >= 256) {
      this.dropped++;
      return;
    }
    this.queue.push(event);
    if (this.delivering) return;
    this.delivering = true;
    try {
      while (this.queue.length) {
        const next = this.queue.shift();
        if (next)
          try {
            this.receive(next);
          } catch {
            this.dropped++;
          }
      }
    } finally {
      this.delivering = false;
    }
  }
}
// The start event carries the request body preview. The end event keeps only its size and id,
// so the response preview gets the whole room of one event.
function withoutRequestPreview(info: NetworkRequestInfo): NetworkRequestInfo {
  const request = info.request;
  if (!request || request.body.value === undefined) return info;
  const { state, reason, size, truncated, bodyId } = request.body;
  return {
    ...info,
    request: { headers: request.headers, body: { state, reason, size, truncated, bodyId } },
  };
}
function clock(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}
