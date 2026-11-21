import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { join } from 'node:path';
import { z } from 'zod';
import { previewRequestSchema } from '@bkb/protocol';
import type { AgentSnapshot, LiveStart, PreviewRequest } from '@bkb/protocol';
import type { AgentClient } from './agent-client';
import { currentPreview } from './preview-service';
import { EmulatorSession, findEmulator } from './emulator-stream';
import type { LiveFrame } from './emulator-stream';

const inputSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('touch'),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    pressure: z.union([z.literal(0), z.literal(1)]),
  }),
  z.strictObject({ type: z.literal('key'), key: z.string().min(1).max(32) }),
]);

// Live device mirror for the dock. Input only reaches the device bound to the selected
// runtime, checked on start and before every input with the preview ownership rules.
export class LiveService {
  private session: { scope: PreviewRequest; emulator: EmulatorSession } | undefined;
  private queue: Promise<void> = Promise.resolve();
  private validatedAt = 0;

  constructor(
    private readonly snapshot: () => Promise<AgentSnapshot>,
    private readonly protoDirectory: string,
  ) {}

  async start(scope: PreviewRequest, width: number): Promise<LiveStart> {
    this.stop();
    const { device } = currentPreview(await this.snapshot(), scope);
    const serial = device.id.startsWith('android:') ? device.id.slice('android:'.length) : '';
    // BKB_LIVE_PREVIEW=0 keeps the screenshot preview, for checks that cover that path.
    const enabled = process.env.BKB_LIVE_PREVIEW !== '0';
    const endpoint =
      enabled && serial.startsWith('emulator-') ? await findEmulator(serial) : undefined;
    if (!endpoint)
      return {
        available: false,
        reason: 'Live preview supports the Android Emulator. This device uses screenshots.',
      };
    const emulator = await EmulatorSession.open(endpoint, this.protoDirectory);
    emulator.start(width);
    this.session = { scope: { ...scope }, emulator };
    return { available: true, device: emulator.device };
  }

  frame(after: number): LiveFrame | null {
    return this.session?.emulator.frame(after) ?? null;
  }

  // Inputs run strictly in order (a touch-up must never overtake its touch-down).
  // Ownership is re-validated at most once per second.
  input(raw: unknown): Promise<void> {
    const next = this.queue.then(() => this.send(raw));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async send(raw: unknown): Promise<void> {
    const session = this.session;
    if (!session) throw new Error('Live preview is not running.');
    if (Date.now() - this.validatedAt > 1000) {
      currentPreview(await this.snapshot(), session.scope);
      this.validatedAt = Date.now();
    }
    const input = inputSchema.parse(raw);
    if (input.type === 'touch') await session.emulator.touch(input.x, input.y, input.pressure);
    else await session.emulator.key(input.key);
  }

  resize(width: number): void {
    this.session?.emulator.start(width);
  }

  stop(): void {
    this.validatedAt = 0;
    this.session?.emulator.close();
    this.session = undefined;
  }
}

export function registerLiveIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  window: BrowserWindow,
  agent: AgentClient,
): void {
  const live = new LiveService(
    () => agent.request({ type: 'snapshot' }),
    join(__dirname, 'protos'),
  );
  const width = z.number().int().min(120).max(4096);
  handle('bkb:live-start', (input) => {
    const fields = z.strictObject({ scope: previewRequestSchema, width }).parse(input);
    return live.start(fields.scope, fields.width);
  });
  handle('bkb:live-frame', (input) => live.frame(z.number().int().min(0).parse(input)));
  handle('bkb:live-input', (input) => live.input(input));
  handle('bkb:live-resize', (input) => live.resize(width.parse(input)));
  handle('bkb:live-stop', () => live.stop());
  window.webContents.on('render-process-gone', () => live.stop());
  window.on('hide', () => live.stop());
  window.once('closed', () => {
    live.stop();
    for (const name of ['start', 'frame', 'input', 'resize', 'stop'])
      ipcMain.removeHandler(`bkb:live-${name}`);
  });
}
