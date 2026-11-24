import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { join } from 'node:path';
import { z } from 'zod';
import { previewRequestSchema } from '@bkb/protocol';
import type { AgentSnapshot, Device, LiveFrame, LiveStart, PreviewRequest } from '@bkb/protocol';
import type { AgentClient } from './agent-client';
import { currentPreview } from './preview-service';
import { EmulatorSession, findEmulator } from './emulator-stream';
import { ScrcpySession } from './scrcpy-session';
import { SimulatorSession } from './simulator-stream';
import { SCRCPY_VERSION } from './scrcpy-protocol';

const inputSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('touch'),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    pressure: z.union([z.literal(0), z.literal(1)]),
  }),
  z.strictObject({ type: z.literal('key'), key: z.string().min(1).max(32) }),
  z.strictObject({
    type: z.literal('button'),
    button: z.enum(['back', 'home', 'recents', 'drawer']),
  }),
]);

interface LiveBackend {
  frame(after: number): LiveFrame | null;
  touch(x: number, y: number, pressure: number): Promise<void>;
  key(key: string): Promise<void>;
  navigate(button: 'back' | 'home' | 'recents'): Promise<void>;
  resize(width: number): void;
  close(): void;
}

async function emulatorBackend(
  serial: string,
  protoDirectory: string,
  width: number,
): Promise<LiveBackend | undefined> {
  const endpoint = await findEmulator(serial);
  if (!endpoint) return undefined;
  const emulator = await EmulatorSession.open(endpoint, protoDirectory);
  emulator.start(width);
  return {
    frame: (after) => emulator.frame(after),
    touch: (x, y, pressure) => emulator.touch(x, y, pressure),
    key: (key) => emulator.key(key),
    navigate: (button) => emulator.navigate(button),
    resize: (next) => emulator.start(next),
    close: () => emulator.close(),
  };
}

async function scrcpyBackend(serial: string, jar: string, width: number): Promise<LiveBackend> {
  // max_size bounds the longer side; phones are taller than wide.
  const session = await ScrcpySession.open(serial, jar, Math.round(width * 2.25));
  return {
    frame: (after) => {
      const next = session.packetsAfter(after);
      const { width: frameWidth, height } = session.size;
      return next && frameWidth && height
        ? {
            kind: 'h264',
            sequence: next.sequence,
            width: frameWidth,
            height,
            packets: next.packets,
          }
        : null;
    },
    touch: (x, y, pressure) => session.touch(x, y, pressure),
    key: (key) => session.key(key),
    navigate: (button) => session.navigate(button),
    resize: () => undefined,
    close: () => session.close(),
  };
}

function simulatorBackend(udid: string): LiveBackend {
  const simulator = new SimulatorSession(udid);
  const unsupported = (): Promise<void> =>
    Promise.reject(new Error('Simulator input is not available.'));
  return {
    frame: (after) => simulator.frame(after),
    touch: unsupported,
    key: unsupported,
    navigate: unsupported,
    resize: () => undefined,
    close: () => simulator.close(),
  };
}

// The app drawer has no key: it is the swipe up from the bottom of the home screen.
async function swipeUp(backend: LiveBackend): Promise<void> {
  const steps = 8;
  await backend.touch(0.5, 0.88, 1);
  for (let step = 1; step <= steps; step++) {
    await new Promise((resolve) => setTimeout(resolve, 16));
    await backend.touch(0.5, 0.88 - (0.5 * step) / steps, 1);
  }
  await backend.touch(0.5, 0.38, 0);
}

// Live device mirror for the dock: Android Emulator over gRPC, physical Android over the
// bundled scrcpy server. Input only reaches the device bound to the selected runtime,
// checked on start and re-checked at most once per second, in order.
export class LiveService {
  // `scope` is absent for a view-only mirror: it shows the screen but accepts no input.
  private session: { scope?: PreviewRequest; backend: LiveBackend } | undefined;
  private queue: Promise<void> = Promise.resolve();
  private validatedAt = 0;

  constructor(
    private readonly snapshot: () => Promise<AgentSnapshot>,
    private readonly files: { protos: string; scrcpy: string },
  ) {}

  async start(scope: PreviewRequest, width: number): Promise<LiveStart> {
    this.stop();
    const { device } = currentPreview(await this.snapshot(), scope);
    return this.open(device, width, { ...scope });
  }

  // Gives a running mirror the input rights of a verified binding without restarting its
  // stream, so the picture does not flicker when the app finishes connecting.
  async bind(scope: PreviewRequest, width: number): Promise<LiveStart> {
    const session = this.session;
    if (!session) return this.start(scope, width);
    const { device } = currentPreview(await this.snapshot(), scope);
    if (device.platform === 'ios') return this.start(scope, width);
    session.scope = { ...scope };
    this.validatedAt = Date.now();
    return { available: true, input: true };
  }

  async mirror(deviceId: string, width: number): Promise<LiveStart> {
    this.stop();
    const device = (await this.snapshot()).devices.find((entry) => entry.id === deviceId);
    if (device?.status !== 'connected')
      return { available: false, reason: 'The device is not connected.' };
    return this.open(device, width, undefined);
  }

  private async open(
    device: Device,
    width: number,
    scope: PreviewRequest | undefined,
  ): Promise<LiveStart> {
    // BKB_LIVE_PREVIEW=0 keeps the screenshot preview, for checks that cover that path.
    if (process.env.BKB_LIVE_PREVIEW === '0')
      return { available: false, reason: 'This device uses screenshot preview.' };
    if (device.platform === 'ios') {
      if (device.kind !== 'simulator')
        return { available: false, reason: 'Physical iOS preview is not supported.' };
      this.session = { ...(scope && { scope }), backend: simulatorBackend(device.id.slice(4)) };
      return { available: true, input: false };
    }
    const serial = device.id.slice('android:'.length);
    const backend = serial.startsWith('emulator-')
      ? await emulatorBackend(serial, this.files.protos, width)
      : await scrcpyBackend(serial, this.files.scrcpy, width);
    if (!backend) return { available: false, reason: 'The emulator gRPC endpoint was not found.' };
    this.session = { ...(scope && { scope }), backend };
    return { available: true, input: !!scope };
  }

  frame(after: number): LiveFrame | null {
    return this.session?.backend.frame(after) ?? null;
  }

  // Inputs run strictly in order (a touch-up must never overtake its touch-down).
  input(raw: unknown): Promise<void> {
    const next = this.queue.then(() => this.send(raw));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async send(raw: unknown): Promise<void> {
    const session = this.session;
    if (!session?.scope) throw new Error('Live preview is not running.');
    if (Date.now() - this.validatedAt > 1000) {
      currentPreview(await this.snapshot(), session.scope);
      this.validatedAt = Date.now();
    }
    const input = inputSchema.parse(raw);
    if (input.type === 'touch') await session.backend.touch(input.x, input.y, input.pressure);
    else if (input.type === 'key') await session.backend.key(input.key);
    else if (input.button === 'drawer') await swipeUp(session.backend);
    else await session.backend.navigate(input.button);
  }

  resize(width: number): void {
    this.session?.backend.resize(width);
  }

  stop(): void {
    this.validatedAt = 0;
    this.session?.backend.close();
    this.session = undefined;
  }
}

export function registerLiveIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  window: BrowserWindow,
  agent: AgentClient,
): void {
  const live = new LiveService(() => agent.request({ type: 'snapshot' }), {
    protos: join(__dirname, 'protos'),
    scrcpy: join(__dirname, 'scrcpy', 'scrcpy-server-v' + SCRCPY_VERSION),
  });
  const width = z.number().int().min(120).max(4096);
  handle('bkb:live-start', (input) => {
    const fields = z.strictObject({ scope: previewRequestSchema, width }).parse(input);
    return live.start(fields.scope, fields.width);
  });
  handle('bkb:live-bind', (input) => {
    const fields = z.strictObject({ scope: previewRequestSchema, width }).parse(input);
    return live.bind(fields.scope, fields.width);
  });
  handle('bkb:live-mirror', (input) => {
    const fields = z.strictObject({ deviceId: z.string().min(1).max(128), width }).parse(input);
    return live.mirror(fields.deviceId, fields.width);
  });
  handle('bkb:live-frame', (input) => live.frame(z.number().int().min(0).parse(input)));
  handle('bkb:live-input', (input) => live.input(input));
  handle('bkb:live-resize', (input) => live.resize(width.parse(input)));
  handle('bkb:live-stop', () => live.stop());
  window.webContents.on('render-process-gone', () => live.stop());
  window.on('hide', () => live.stop());
  window.once('closed', () => {
    live.stop();
    for (const name of ['start', 'bind', 'mirror', 'frame', 'input', 'resize', 'stop'])
      ipcMain.removeHandler(`bkb:live-${name}`);
  });
}
