import { previewValue } from '@bkb/core/preview';
import { describeError } from './errors';
import { formatQueryKey } from './key';
import type { MutationCacheLike, MutationLike } from './types';
import type { CacheEvent } from '../../../protocol/src/query-cache-provider';

// `loading` in React Query 3 and 4, `pending` in 5.
function isRunning(status: string): boolean {
  return status === 'loading' || status === 'pending';
}

interface Seen {
  status: string;
  startedAt: number | null;
}

function isMutation(value: unknown): value is MutationLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { mutationId?: unknown }).mutationId === 'number'
  );
}

function mutationOf(event: unknown): MutationLike | undefined {
  if (isMutation(event)) return event;
  const inner = (event as { mutation?: unknown } | null)?.mutation;
  return isMutation(inner) ? inner : undefined;
}

function nameOf(mutation: MutationLike): string {
  const key = mutation.options?.mutationKey;
  return key === undefined ? 'mutation' : formatQueryKey(key);
}

// Reports when a mutation starts and how it ends. The variables are shown through the shared
// preview, so credential-like fields are withheld.
export class MutationWatcher {
  private readonly seen = new Map<number, Seen>();
  private stopSubscription: (() => void) | undefined;

  constructor(
    private readonly cache: MutationCacheLike,
    private readonly clientId: string,
    private readonly emit: (event: CacheEvent) => void,
    private readonly now: () => number = Date.now,
  ) {}

  start(): void {
    for (const mutation of this.cache.getAll())
      this.seen.set(mutation.mutationId, { status: mutation.state.status, startedAt: null });
    this.stopSubscription = this.cache.subscribe((event) => {
      const mutation = mutationOf(event);
      if (mutation) this.observe(mutation);
    });
  }

  stop(): void {
    this.stopSubscription?.();
    this.stopSubscription = undefined;
  }

  private observe(mutation: MutationLike): void {
    const id = mutation.mutationId;
    const entry = this.seen.get(id) ?? { status: 'idle', startedAt: null };
    this.seen.set(id, entry);
    const status = mutation.state.status;
    const wasRunning = isRunning(entry.status);
    if (isRunning(status) && !wasRunning) {
      entry.startedAt = this.now();
      this.send(mutation, 'started', null, null);
    } else if (wasRunning && (status === 'success' || status === 'error')) {
      const durationMs = entry.startedAt === null ? 0 : this.now() - entry.startedAt;
      const error = status === 'error' ? describeError(mutation.state.error) : null;
      this.send(mutation, status === 'error' ? 'failed' : 'succeeded', durationMs, error);
    }
    entry.status = status;
  }

  private send(
    mutation: MutationLike,
    phase: 'started' | 'succeeded' | 'failed',
    durationMs: number | null,
    error: string | null,
  ): void {
    this.emit({
      kind: 'mutation',
      clientId: this.clientId,
      mutationId: mutation.mutationId,
      name: nameOf(mutation),
      phase,
      variables: phase === 'started' ? previewValue('variables', mutation.state.variables) : null,
      durationMs,
      error,
      timestamp: this.now(),
    });
  }
}
