import { afterEach, expect, it, vi } from 'vitest';
import { layeredNetworkSink } from '../packages/sdk/src/network/dedupe';
import type { NetworkEvent } from '../packages/protocol/src/network-provider';

function event(requestId: string, phase: 'start' | 'end', url = 'http://x/api'): NetworkEvent {
  const base = { version: 1, requestId, method: 'GET', url, timestamp: 1 } as const;
  return phase === 'start'
    ? { ...base, transport: 'fetch', phase }
    : { ...base, transport: 'fetch', phase, outcome: 'response', boundary: 'headers' };
}

afterEach(() => vi.useRealTimers());

it('drops a native request that a JavaScript request already covers', () => {
  const seen: string[] = [];
  const sink = layeredNetworkSink((e) => seen.push(e.requestId + e.phase));
  sink.javascript(event('js', 'start'));
  sink.native(event('n', 'start'));
  sink.native(event('n', 'end'));
  sink.javascript(event('js', 'end'));
  expect(seen).toEqual(['jsstart', 'jsend']);
});

it('keeps native requests without a JavaScript twin', () => {
  const seen: string[] = [];
  const sink = layeredNetworkSink((e) => seen.push(e.requestId + e.phase));
  sink.native(event('n', 'start', 'http://x/image.png'));
  sink.native(event('n', 'end', 'http://x/image.png'));
  expect(seen).toEqual(['nstart', 'nend']);
});

it('stops matching once the JavaScript request ended and the grace period passed', () => {
  vi.useFakeTimers();
  const seen: string[] = [];
  const sink = layeredNetworkSink((e) => seen.push(e.requestId + e.phase));
  sink.javascript(event('js', 'start'));
  sink.javascript(event('js', 'end'));
  vi.advanceTimersByTime(600);
  sink.native(event('n', 'start'));
  expect(seen).toEqual(['jsstart', 'jsend', 'nstart']);
});
