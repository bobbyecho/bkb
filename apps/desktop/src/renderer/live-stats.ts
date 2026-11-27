const WINDOW_MS = 1000;
const LATENCY_SAMPLES = 20;

export interface MirrorStatsSnapshot {
  // Frames painted during the last second.
  fps: number;
  // Median time from an input to the next painted frame, over the last inputs; undefined
  // until one was measured.
  inputToFrameMs: number | undefined;
}

// Rolling numbers for the live mirror. In memory only; nothing is saved or exported.
// "Input to frame" is an estimate: the next frame after an input can have been captured
// just before it, and an unrelated animation frame counts the same.
export class MirrorStats {
  private frames: number[] = [];
  private inputAt: number | undefined;
  private latencies: number[] = [];

  framePainted(now: number): void {
    this.frames.push(now);
    if (this.inputAt === undefined) return;
    this.latencies.push(now - this.inputAt);
    if (this.latencies.length > LATENCY_SAMPLES) this.latencies.shift();
    this.inputAt = undefined;
  }

  // Only the first input after a painted frame starts a measurement, so a drag counts once.
  inputSent(now: number): void {
    this.inputAt ??= now;
  }

  snapshot(now: number): MirrorStatsSnapshot {
    this.frames = this.frames.filter((time) => now - time < WINDOW_MS);
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const middle = sorted[Math.floor(sorted.length / 2)];
    return {
      fps: this.frames.length,
      inputToFrameMs: middle === undefined ? undefined : Math.round(middle),
    };
  }
}
