import { execFile } from 'node:child_process';
import type { LiveFrame } from '@bkb/protocol';

// Width and height from the first JPEG start-of-frame marker (baseline or progressive).
export function jpegSize(data: Uint8Array): { width: number; height: number } | undefined {
  let offset = 2;
  while (offset + 9 < data.length) {
    if (data[offset] !== 0xff) return undefined;
    const marker = data[offset + 1] ?? 0;
    const length = ((data[offset + 2] ?? 0) << 8) | (data[offset + 3] ?? 0);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2)
      return {
        height: ((data[offset + 5] ?? 0) << 8) | (data[offset + 6] ?? 0),
        width: ((data[offset + 7] ?? 0) << 8) | (data[offset + 8] ?? 0),
      };
    offset += 2 + length;
  }
  return undefined;
}

function screenshot(udid: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    execFile(
      'xcrun',
      ['simctl', 'io', udid, 'screenshot', '--type=jpeg', '-'],
      { encoding: 'buffer', maxBuffer: 32 << 20, timeout: 5000 },
      (error, stdout) => {
        if (error) reject(new Error('Simulator screenshot failed: ' + error.message));
        else resolve(new Uint8Array(stdout));
      },
    ),
  );
}

// View-only Simulator mirror: sequential JPEG screenshots (about 6 per second measured).
// Simulator input needs a private CoreSimulator HID helper and is not provided.
export class SimulatorSession {
  private latest: LiveFrame | undefined;
  private running = true;

  constructor(private readonly udid: string) {
    void this.loop();
  }

  frame(after: number): LiveFrame | null {
    return this.latest && this.latest.sequence > after ? this.latest : null;
  }

  close(): void {
    this.running = false;
  }

  private async loop(): Promise<void> {
    let sequence = 0;
    while (this.running) {
      const data = await screenshot(this.udid).catch(() => undefined);
      const size = data && jpegSize(data);
      if (data && size) this.latest = { kind: 'jpeg', sequence: ++sequence, ...size, data };
      else await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}
