import { EVENT_RETENTION as limits, matchesEventScope, eventIdentity } from '@bkb/protocol';
import { NETWORK_CHANNEL } from '@bkb/protocol';
import type { EventRetention, EventScope, LogEvent } from '@bkb/protocol';
interface RetainedEvent {
  event: LogEvent;
  bytes: number;
  receivedAt: number;
}
interface Sequence {
  sequence: number;
  receivedAt: number;
  workspaceId: string;
}
export class EventBuffer {
  private readonly entries = new Map<string, RetainedEvent>();
  private readonly workspaces = new Map<string, EventRetention>();
  private readonly sequences = new Map<string, Sequence>();
  private bytes = 0;
  private dropped = 0;
  constructor(private readonly clock = () => performance.now()) {}
  add(event: LogEvent): boolean {
    this.expire();
    const key = eventIdentity(event);
    if (this.entries.has(key) || this.replayed(event)) return false;
    const bytes = Buffer.byteLength(JSON.stringify(event));
    const workspace = this.workspace(event.workspaceId);
    if (bytes > limits.eventBytes) {
      workspace.oversizedEvents++;
      this.dropped++;
      return false;
    }
    this.entries.set(key, { event, bytes, receivedAt: this.clock() });
    this.bytes += bytes;
    workspace.retainedBytes += bytes;
    workspace.retainedEvents++;
    while (
      workspace.retainedEvents > limits.workspaceEvents ||
      workspace.retainedBytes > limits.workspaceBytes
    ) {
      const oldest = [...this.entries].find(
        ([, entry]) => entry.event.workspaceId === event.workspaceId,
      );
      if (!oldest) break;
      this.remove(oldest[0], 'evictedEvents');
    }
    while (this.entries.size > limits.maxEvents || this.bytes > limits.maxBytes) {
      const oldest = this.entries.keys().next().value;
      if (!oldest) break;
      this.remove(oldest, 'evictedEvents');
    }
    return this.entries.has(key);
  }
  snapshot(): { events: LogEvent[]; retention: EventRetention[]; droppedEvents: number } {
    this.expire();
    return {
      events: [...this.entries.values()].map((entry) => entry.event),
      retention: [...this.workspaces.values()].map((state) => ({ ...state })),
      droppedEvents: this.dropped,
    };
  }
  clear(scope: EventScope): void {
    for (const [key, entry] of this.entries)
      if (
        matchesEventScope(entry.event, scope) &&
        !(scope.channel === NETWORK_CHANNEL && entry.event.name === 'coverage')
      )
        this.remove(key);
  }
  removeWorkspace(workspaceId: string): void {
    for (const [key, entry] of this.entries)
      if (entry.event.workspaceId === workspaceId) this.remove(key);
    for (const [key, sequence] of this.sequences)
      if (sequence.workspaceId === workspaceId) this.sequences.delete(key);
    this.workspaces.delete(workspaceId);
  }
  private workspace(workspaceId: string): EventRetention {
    let state = this.workspaces.get(workspaceId);
    if (!state) {
      state = {
        workspaceId,
        retainedEvents: 0,
        retainedBytes: 0,
        evictedEvents: 0,
        expiredEvents: 0,
        oversizedEvents: 0,
      };
      this.workspaces.set(workspaceId, state);
    }
    return state;
  }
  private remove(key: string, reason?: 'evictedEvents' | 'expiredEvents'): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    const workspace = this.workspace(entry.event.workspaceId);
    workspace.retainedBytes -= entry.bytes;
    workspace.retainedEvents--;
    this.bytes -= entry.bytes;
    this.entries.delete(key);
    if (reason) {
      workspace[reason]++;
      this.dropped++;
    }
  }
  private expire(): void {
    const cutoff = this.clock() - limits.lifetimeMs;
    for (const [key, entry] of this.entries) {
      if (entry.receivedAt > cutoff) break;
      this.remove(key, 'expiredEvents');
    }
    for (const [key, sequence] of this.sequences)
      if (sequence.receivedAt <= cutoff) this.sequences.delete(key);
  }
  private replayed(event: LogEvent): boolean {
    if (event.source !== 'sdk') return false;
    const key = JSON.stringify([event.workspaceId, event.targetId, event.runtimeInstanceId]);
    const previous = this.sequences.get(key);
    if (previous && event.sequence <= previous.sequence) return true;
    this.sequences.delete(key);
    this.sequences.set(key, {
      sequence: event.sequence,
      receivedAt: this.clock(),
      workspaceId: event.workspaceId,
    });
    if (this.sequences.size > 2048) {
      const oldest = this.sequences.keys().next().value;
      if (oldest) this.sequences.delete(oldest);
    }
    return false;
  }
}
