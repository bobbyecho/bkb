import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LiveFrame } from '@bkb/protocol';

export interface EmulatorEndpoint {
  serial: string;
  port: number;
  token: string;
}

// Emulators publish their gRPC port and token in a per-process discovery file.
export function discoveryDirectory(): string {
  if (process.platform === 'darwin')
    return join(homedir(), 'Library/Caches/TemporaryItems/avd/running');
  return join(process.env.XDG_RUNTIME_DIR ?? join(homedir(), '.android'), 'avd/running');
}

export function parseDiscovery(content: string): Partial<EmulatorEndpoint> {
  const fields = new Map(
    content
      .split('\n')
      .map((line) => line.split('='))
      .filter((pair) => pair.length >= 2)
      .map(([key = '', ...value]) => [key.trim(), value.join('=').trim()]),
  );
  const port = Number(fields.get('grpc.port'));
  const serial = fields.get('port.serial');
  const token = fields.get('grpc.token');
  return {
    ...(serial ? { serial: 'emulator-' + serial } : {}),
    ...(Number.isInteger(port) && port > 0 ? { port } : {}),
    ...(token ? { token } : {}),
  };
}

export async function findEmulator(
  serial: string,
  directory = discoveryDirectory(),
): Promise<EmulatorEndpoint | undefined> {
  const names = await readdir(directory).catch(() => []);
  for (const name of names.filter((entry) => entry.endsWith('.ini'))) {
    const found = parseDiscovery(await readFile(join(directory, name), 'utf8').catch(() => ''));
    if (found.serial === serial && found.port && found.token)
      return { serial, port: found.port, token: found.token };
  }
  return undefined;
}

type Callback<T> = (error: grpc.ServiceError | null, value: T) => void;
interface ControllerStub extends grpc.Client {
  getStatus(input: object, metadata: grpc.Metadata, done: Callback<StatusReply>): void;
  sendTouch(input: object, metadata: grpc.Metadata, done: Callback<object>): void;
  sendKey(input: object, metadata: grpc.Metadata, done: Callback<object>): void;
  streamScreenshot(input: object, metadata: grpc.Metadata): grpc.ClientReadableStream<ImageReply>;
}
interface StatusReply {
  hardwareConfig?: { entry?: { key: string; value: string }[] };
}
interface ImageReply {
  format: { width: number; height: number };
  image: Buffer;
}

function controller(endpoint: EmulatorEndpoint, protoDirectory: string): ControllerStub {
  const definition = protoLoader.loadSync('emulator_controller.proto', {
    includeDirs: [protoDirectory],
    longs: Number,
    enums: String,
    defaults: true,
  });
  const loaded = grpc.loadPackageDefinition(definition) as unknown as {
    android: { emulation: { control: { EmulatorController: grpc.ServiceClientConstructor } } };
  };
  const Controller = loaded.android.emulation.control.EmulatorController;
  return new Controller('localhost:' + endpoint.port, grpc.credentials.createInsecure(), {
    'grpc.max_receive_message_length': 64 << 20,
  }) as unknown as ControllerStub;
}

const RESTART_DELAY_MS = 500;

// One emulator connection: a scaled RGBA frame stream plus touch and key input in
// normalized coordinates. Frames are kept latest-only; slow readers skip frames.
export class EmulatorSession {
  private latest: LiveFrame | undefined;
  private stream: grpc.ClientReadableStream<ImageReply> | undefined;
  private closed = false;
  private readonly metadata = new grpc.Metadata();
  private constructor(
    private readonly stub: ControllerStub,
    endpoint: EmulatorEndpoint,
    readonly device: { width: number; height: number },
  ) {
    this.metadata.set('authorization', 'Bearer ' + endpoint.token);
  }

  static async open(endpoint: EmulatorEndpoint, protoDirectory: string): Promise<EmulatorSession> {
    const stub = controller(endpoint, protoDirectory);
    const metadata = new grpc.Metadata();
    metadata.set('authorization', 'Bearer ' + endpoint.token);
    const status = await new Promise<StatusReply>((resolve, reject) =>
      stub.getStatus({}, metadata, (error, value) => (error ? reject(error) : resolve(value))),
    );
    const entry = (key: string): number =>
      Number(status.hardwareConfig?.entry?.find((item) => item.key === key)?.value);
    const device = { width: entry('hw.lcd.width'), height: entry('hw.lcd.height') };
    if (!(device.width > 0 && device.height > 0)) {
      stub.close();
      throw new Error('The emulator did not report its display size.');
    }
    return new EmulatorSession(stub, endpoint, device);
  }

  start(width: number): void {
    // Forget the old stream before cancelling it, so its own ending does not reopen it.
    const previous = this.stream;
    this.stream = undefined;
    previous?.cancel();
    const scaled = Math.max(120, Math.min(this.device.width, Math.round(width)));
    // The emulator scales only when both width and height are set.
    const height = Math.round((scaled * this.device.height) / this.device.width);
    const stream = this.stub.streamScreenshot(
      { format: 'RGBA8888', width: scaled, height },
      this.metadata,
    );
    let sequence = this.latest?.sequence ?? 0;
    stream.on('data', (image: ImageReply) => {
      this.latest = {
        kind: 'rgba',
        sequence: ++sequence,
        width: image.format.width,
        height: image.format.height,
        data: new Uint8Array(image.image),
      };
    });
    // A stream that ends or fails by itself (not replaced or closed here) is opened again, so
    // the picture never stays frozen on its last frame.
    const reopen = (): void => {
      if (this.closed || this.stream !== stream) return;
      this.stream = undefined;
      setTimeout(() => {
        if (!this.closed && !this.stream) this.start(width);
      }, RESTART_DELAY_MS).unref();
    };
    stream.on('error', reopen);
    stream.on('end', reopen);
    this.stream = stream;
  }

  frame(after: number): LiveFrame | null {
    return this.latest && this.latest.sequence > after ? this.latest : null;
  }

  touch(x: number, y: number, pressure: number): Promise<void> {
    const touch = {
      x: Math.round(clamp(x) * (this.device.width - 1)),
      y: Math.round(clamp(y) * (this.device.height - 1)),
      identifier: 0,
      pressure,
    };
    return this.unary('sendTouch', { touches: [touch] });
  }

  key(key: string): Promise<void> {
    return this.unary('sendKey', { eventType: 'keypress', key });
  }

  // The emulator's own names for the navigation buttons.
  navigate(button: 'back' | 'home' | 'recents'): Promise<void> {
    const key = { back: 'GoBack', home: 'GoHome', recents: 'AppSwitch' }[button];
    return this.key(key);
  }

  close(): void {
    this.closed = true;
    this.stream?.cancel();
    this.stub.close();
  }

  private unary(method: 'sendTouch' | 'sendKey', input: object): Promise<void> {
    return new Promise((resolve, reject) =>
      this.stub[method](input, this.metadata, (error) => (error ? reject(error) : resolve())),
    );
  }
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}
