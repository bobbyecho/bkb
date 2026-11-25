import { describe, expect, it } from 'vitest';
import { SessionStore } from '../packages/agent/src/store';
import { networkBodyChunkSchema } from '../packages/protocol/src';
import type { EventScope, Target } from '../packages/protocol/src';

function runtime(workspaceId: string, id: string): Target {
  return {
    id,
    workspaceId,
    runtimeInstanceId: id,
    status: 'connected',
    source: 'sdk',
  } as unknown as Target;
}

function keep(store: SessionStore, target: Target, bodyId: string, kind?: 'log' | 'network'): void {
  store.networkBodies.receive(target, {
    type: 'network-body',
    ...(kind ? { kind } : {}),
    bodyId,
    index: 0,
    last: true,
    text: 'full ' + bodyId,
  });
}

function kept(store: SessionStore, target: Target, bodyId: string): boolean {
  try {
    store.networkBodies.read({
      workspaceId: target.workspaceId,
      targetId: target.id,
      bodyId,
      offset: 0,
    });
    return true;
  } catch {
    return false;
  }
}

const scope = (change: Partial<EventScope>): EventScope => ({
  workspaceId: 'w1',
  targetId: 'all',
  deviceId: 'all',
  metroEndpoint: 'all',
  layer: 'console',
  ...change,
});

describe('long log values in the shared body store', () => {
  it('accepts the log kind on the wire and rejects another', () => {
    const chunk = { type: 'network-body', bodyId: 'a', index: 0, last: true, text: '' };
    expect(networkBodyChunkSchema.safeParse({ ...chunk, kind: 'log' }).success).toBe(true);
    expect(networkBodyChunkSchema.safeParse({ ...chunk, kind: 'other' }).success).toBe(false);
  });

  it('reads a value only for the workspace and runtime that sent it', () => {
    const store = new SessionStore();
    const mine = runtime('w1', 't1');
    keep(store, mine, 'v', 'log');
    expect(kept(store, mine, 'v')).toBe(true);
    expect(kept(store, runtime('w2', 't1'), 'v')).toBe(false);
    expect(kept(store, runtime('w1', 't2'), 'v')).toBe(false);
  });

  it('clears log values with the console channel and Network bodies with the network one', () => {
    const store = new SessionStore();
    const target = runtime('w1', 't1');
    keep(store, target, 'log-value', 'log');
    keep(store, target, 'net-body');
    store.clearEvents(scope({ channel: 'console' }));
    expect(kept(store, target, 'log-value')).toBe(false);
    expect(kept(store, target, 'net-body')).toBe(true);
    keep(store, target, 'log-again', 'log');
    store.clearEvents(scope({ channel: 'bkb.network' }));
    expect(kept(store, target, 'net-body')).toBe(false);
    expect(kept(store, target, 'log-again')).toBe(true);
  });

  it('clears both kinds with a whole console clear, an app reload and the workspace', () => {
    const store = new SessionStore();
    const target = runtime('w1', 't1');
    const other = runtime('w2', 't2');
    keep(store, target, 'a', 'log');
    keep(store, target, 'b');
    keep(store, other, 'c', 'log');
    store.clearEvents(scope({}));
    expect([kept(store, target, 'a'), kept(store, target, 'b')]).toEqual([false, false]);
    expect(kept(store, other, 'c')).toBe(true);
    keep(store, target, 'd', 'log');
    store.clearForReload('w1');
    expect(kept(store, target, 'd')).toBe(false);
    store.removeProject('w2');
    expect(kept(store, other, 'c')).toBe(false);
  });
});
