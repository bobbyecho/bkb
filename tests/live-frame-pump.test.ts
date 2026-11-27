import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveFrame } from '../packages/protocol/src';
import { LiveFramePump } from '../apps/desktop/src/main/live-frame-pump';

const frame = (sequence: number): LiveFrame => ({
  kind: 'rgba',
  sequence,
  width: 1,
  height: 1,
  data: new Uint8Array(4),
});

describe('LiveFramePump', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function pumpOver(latest: { value: number }) {
    const sent: number[] = [];
    const pump = new LiveFramePump(
      (after) => (latest.value > after ? frame(latest.value) : null),
      (next) => sent.push(next.sequence),
      () => Date.now(),
    );
    return { pump, sent };
  }

  it('pushes a new frame once, as soon as one exists', () => {
    const latest = { value: 0 };
    const { pump, sent } = pumpOver(latest);
    pump.start();
    vi.advanceTimersByTime(20);
    expect(sent).toEqual([]);
    latest.value = 1;
    vi.advanceTimersByTime(20);
    expect(sent).toEqual([1]);
    pump.stop();
  });

  it('keeps at most two frames in flight until they are acknowledged', () => {
    const latest = { value: 1 };
    const { pump, sent } = pumpOver(latest);
    pump.start();
    vi.advanceTimersByTime(8);
    latest.value = 2;
    vi.advanceTimersByTime(8);
    latest.value = 3;
    vi.advanceTimersByTime(40);
    expect(sent).toEqual([1, 2]);
    pump.acknowledge();
    vi.advanceTimersByTime(8);
    expect(sent).toEqual([1, 2, 3]);
    pump.stop();
  });

  it('recovers when acknowledgements never arrive', () => {
    const latest = { value: 1 };
    const { pump, sent } = pumpOver(latest);
    pump.start();
    vi.advanceTimersByTime(8);
    latest.value = 2;
    vi.advanceTimersByTime(8);
    latest.value = 3;
    vi.advanceTimersByTime(600);
    expect(sent).toEqual([1, 2, 3]);
    pump.stop();
  });

  it('starts a new subscriber from the latest frame and stops sending after stop', () => {
    const latest = { value: 5 };
    const { pump, sent } = pumpOver(latest);
    pump.start();
    vi.advanceTimersByTime(8);
    pump.stop();
    latest.value = 6;
    vi.advanceTimersByTime(40);
    expect(sent).toEqual([5]);
    pump.start();
    vi.advanceTimersByTime(8);
    expect(sent).toEqual([5, 6]);
    pump.stop();
  });
});
