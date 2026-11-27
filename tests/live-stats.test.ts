import { expect, it } from 'vitest';
import { MirrorStats } from '../apps/desktop/src/renderer/live-stats';

it('counts the frames painted during the last second', () => {
  const stats = new MirrorStats();
  for (let time = 0; time < 1500; time += 20) stats.framePainted(time);
  expect(stats.snapshot(1500).fps).toBe(49);
  expect(stats.snapshot(5000).fps).toBe(0);
});

it('measures the time from the first input after a frame to the next frame', () => {
  const stats = new MirrorStats();
  expect(stats.snapshot(0).inputToFrameMs).toBeUndefined();
  stats.inputSent(100);
  stats.inputSent(110);
  stats.framePainted(150);
  stats.framePainted(170);
  expect(stats.snapshot(200).inputToFrameMs).toBe(50);
});

it('reports the median of recent measurements', () => {
  const stats = new MirrorStats();
  for (const delay of [30, 90, 40]) {
    stats.inputSent(1000);
    stats.framePainted(1000 + delay);
  }
  expect(stats.snapshot(1200).inputToFrameMs).toBe(40);
});
