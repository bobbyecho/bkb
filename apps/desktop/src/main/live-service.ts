import { z } from 'zod';
import type { AgentSnapshot, Device, LiveFrame, LiveStart, PreviewRequest } from '@bkb/protocol';
import { currentPreview } from './preview-service';
import { EmulatorSession, findEmulator } from './emulator-stream';
import { ScrcpySession } from './scrcpy-session';
import { SimulatorSession } from './simulator-stream';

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

export interface LiveBackend {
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

// Opens the mirror backend for a device, or says why there is none.
export async function openLiveBackend(
  device: Device,
  width: number,
  files: { protos: string; scrcpy: string },
): Promise<LiveBackend | string> {
  // BKB_LIVE_PREVIEW=0 keeps the screenshot preview, for checks that cover that path.
  if (process.env.BKB_LIVE_PREVIEW === '0') return 'This device uses screenshot preview.';
  if (device.platform === 'ios')
    return device.kind === 'simulator'
      ? simulatorBackend(device.id.slice(4))
      : 'Physical iOS preview is not supported.';
  const serial = device.id.slice('android:'.length);
  const backend = serial.startsWith('emulator-')
    ? await emulatorBackend(serial, files.protos, width)
    : await scrcpyBackend(serial, files.scrcpy, width);
  return backend ?? 'The emulator gRPC endpoint was not found.';
}

interface LiveSession {
  // Absent for a mirror of a device with no app bound yet: its input is checked against the
  // device alone.
  scope?: PreviewRequest;
  backend: LiveBackend;
  device: Device;
  width: number;
}

type OpenBackend = (device: Device, width: number) => Promise<LiveBackend | string>;

// Live device mirror for the dock: Android Emulator over gRPC, physical Android over the
// bundled scrcpy server. Input only reaches the selected device: the one bound to the selected
// runtime or, while no app is bound, the selected connected device. It is checked on start and
// re-checked at most once per second, in order. Exactly one backend
// streams at a time: a start that a stop or a newer start overtook closes what it opened.
export class LiveService {
  private session: LiveSession | undefined;
  private paused: Omit<LiveSession, 'backend'> | undefined;
  private opening: Promise<LiveStart> | undefined;
  private generation = 0;
  // Frame sequences keep growing across reopened backends, so the renderer takes new frames.
  private base = 0;
  private served = 0;
  private queue: Promise<void> = Promise.resolve();
  private validatedAt = 0;

  constructor(
    private readonly snapshot: () => Promise<AgentSnapshot>,
    private readonly openBackend: OpenBackend,
  ) {}

  async start(scope: PreviewRequest, width: number): Promise<LiveStart> {
    this.stop();
    const { device } = currentPreview(await this.snapshot(), scope);
    return this.open(device, width, { ...scope });
  }

  // Gives a running mirror the input rights of a verified binding without restarting its
  // stream, so the picture does not flicker when the app finishes connecting. A mirror that
  // is still opening is awaited rather than raced by a second stream.
  async bind(scope: PreviewRequest, width: number): Promise<LiveStart> {
    if (!this.session && this.opening) await this.opening.catch(() => undefined);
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

  private open(
    device: Device,
    width: number,
    scope: PreviewRequest | undefined,
  ): Promise<LiveStart> {
    const generation = ++this.generation;
    const opening = this.openBackend(device, width).then((backend): LiveStart => {
      if (typeof backend === 'string') return { available: false, reason: backend };
      if (generation !== this.generation) {
        backend.close();
        return { available: false, reason: 'A newer preview replaced this one.' };
      }
      this.base = this.served;
      this.session = { ...(scope && { scope }), backend, device, width };
      return { available: true, input: device.platform !== 'ios' };
    });
    this.opening = opening;
    void opening.finally(() => {
      if (this.opening === opening) this.opening = undefined;
    });
    return opening;
  }

  frame(after: number): LiveFrame | null {
    const frame = this.session?.backend.frame(Math.max(0, after - this.base));
    if (!frame) return null;
    const sequence = frame.sequence + this.base;
    this.served = Math.max(this.served, sequence);
    return { ...frame, sequence };
  }

  // Inputs run strictly in order (a touch-up must never overtake its touch-down).
  input(raw: unknown): Promise<void> {
    const next = this.queue.then(() => this.send(raw));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async send(raw: unknown): Promise<void> {
    const session = this.session;
    if (!session) throw new Error('Live preview is not running.');
    if (Date.now() - this.validatedAt > 1000) {
      if (session.scope) currentPreview(await this.snapshot(), session.scope);
      else await this.requireConnected(session.device);
      this.validatedAt = Date.now();
    }
    const input = inputSchema.parse(raw);
    if (input.type === 'touch') await session.backend.touch(input.x, input.y, input.pressure);
    else if (input.type === 'key') await session.backend.key(input.key);
    else if (input.button === 'drawer') await swipeUp(session.backend);
    else await session.backend.navigate(input.button);
  }

  private async requireConnected(device: Device): Promise<void> {
    const current = (await this.snapshot()).devices.find((entry) => entry.id === device.id);
    if (current?.status !== 'connected') throw new Error('The device is not connected.');
  }

  resize(width: number): void {
    const session = this.session;
    if (!session) return;
    session.width = width;
    session.backend.resize(width);
  }

  // A hidden or minimized window stops streaming; showing it again reopens the same mirror,
  // with the same input rights, so the picture does not stay frozen on the last frame.
  pause(): void {
    const session = this.session;
    if (!session) return;
    this.paused = {
      device: session.device,
      width: session.width,
      ...(session.scope && { scope: session.scope }),
    };
    this.generation++;
    this.closeSession();
  }

  async resume(): Promise<void> {
    const paused = this.paused;
    if (!paused || this.session) return;
    this.paused = undefined;
    await this.open(paused.device, paused.width, paused.scope);
  }

  stop(): void {
    this.paused = undefined;
    this.generation++;
    this.closeSession();
  }

  private closeSession(): void {
    this.validatedAt = 0;
    this.session?.backend.close();
    this.session = undefined;
  }
}
