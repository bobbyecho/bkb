import type { LiveFrame } from '@bkb/protocol';

const POLL_MS = 4;
// Two frames in flight keep the renderer busy while the next one travels.
const MAX_IN_FLIGHT = 2;
// A renderer that never acknowledges (reloaded, busy) must not stall the stream for good.
const ACK_TIMEOUT_MS = 500;

// Pushes live frames to the renderer as soon as a backend has a new one, instead of waiting
// for the renderer to ask. Backends keep only the latest frame, so a renderer that falls
// behind skips frames; acknowledgements bound how many are on their way.
export class LiveFramePump {
  private timer: ReturnType<typeof setInterval> | undefined;
  private served = 0;
  private inFlight = 0;
  private lastSentAt = 0;

  constructor(
    private readonly nextFrame: (after: number) => LiveFrame | null,
    private readonly send: (frame: LiveFrame) => void,
    private readonly now: () => number = Date.now,
  ) {}

  // A new subscriber starts from the latest frame of whatever is running.
  start(): void {
    this.stop();
    this.served = 0;
    this.inFlight = 0;
    this.timer = setInterval(() => this.tick(), POLL_MS);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  acknowledge(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
  }

  private tick(): void {
    if (this.inFlight >= MAX_IN_FLIGHT) {
      if (this.now() - this.lastSentAt < ACK_TIMEOUT_MS) return;
      this.inFlight = 0;
    }
    const frame = this.nextFrame(this.served);
    if (!frame) return;
    this.served = frame.sequence;
    this.inFlight++;
    this.lastSentAt = this.now();
    this.send(frame);
  }
}
