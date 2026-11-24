import { execFile, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { connect } from 'node:net';
import type { Socket } from 'node:net';
import { promisify } from 'node:util';
import type { LiveVideoPacket } from '@bkb/protocol';
import {
  ANDROID_KEYCODES,
  SCRCPY_VERSION,
  TOUCH_DOWN,
  TOUCH_MOVE,
  TOUCH_UP,
  VideoStreamParser,
  keycodeMessage,
  NAVIGATION_KEYCODES,
  textMessage,
  touchMessage,
} from './scrcpy-protocol';

const run = promisify(execFile);
const REMOTE_JAR = '/data/local/tmp/bkb-scrcpy-server.jar';
const MAX_QUEUED_PACKETS = 240;

// Physical Android live session: the bundled scrcpy server encodes the screen to H.264
// and injects input. Packets are queued in order for the renderer's WebCodecs decoder.
export class ScrcpySession {
  private readonly packets: (LiveVideoPacket & { sequence: number })[] = [];
  private config: Uint8Array | undefined;
  private sequence = 0;
  private pressed = false;
  size = { width: 0, height: 0 };

  private constructor(
    private readonly serial: string,
    private readonly port: number,
    private readonly server: ChildProcess,
    private readonly video: Socket,
    private readonly control: Socket,
  ) {}

  static async open(serial: string, jar: string, maxSize: number): Promise<ScrcpySession> {
    const adb = (args: string[]) => run('adb', ['-s', serial, ...args], { timeout: 15000 });
    await adb(['push', jar, REMOTE_JAR]);
    const scid = randomInt(1, 0x7fffffff).toString(16).padStart(8, '0');
    const port = Number(
      (await adb(['forward', 'tcp:0', `localabstract:scrcpy_${scid}`])).stdout.trim(),
    );
    const server = spawn(
      'adb',
      [
        '-s',
        serial,
        'shell',
        `CLASSPATH=${REMOTE_JAR}`,
        'app_process',
        '/',
        'com.genymobile.scrcpy.Server',
        SCRCPY_VERSION,
        `scid=${scid}`,
        'log_level=warn',
        'tunnel_forward=true',
        'audio=false',
        'control=true',
        'video_codec=h264',
        `max_size=${maxSize}`,
        'max_fps=30',
        'cleanup=true',
        'power_on=true',
      ],
      { stdio: 'ignore' },
    );
    try {
      const video = await connectWhenReady(port);
      const control = await connectSocket(port);
      const session = new ScrcpySession(serial, port, server, video, control);
      session.read();
      return session;
    } catch (error) {
      server.kill();
      await adb(['forward', '--remove', `tcp:${port}`]).catch(() => undefined);
      throw error;
    }
  }

  packetsAfter(after: number): { sequence: number; packets: LiveVideoPacket[] } | null {
    const fresh = this.packets.filter((packet) => packet.sequence > after);
    if (!fresh.length) return null;
    return {
      sequence: fresh.at(-1)?.sequence ?? after,
      packets: fresh.map(({ key, config, data }) => ({ key, config, data })),
    };
  }

  touch(x: number, y: number, pressure: number): Promise<void> {
    const { width, height } = this.size;
    if (!width || !height) return Promise.resolve();
    const action = pressure ? (this.pressed ? TOUCH_MOVE : TOUCH_DOWN) : TOUCH_UP;
    this.pressed = !!pressure;
    return this.write(
      touchMessage(action, x * (width - 1), y * (height - 1), width, height, pressure),
    );
  }

  async navigate(button: keyof typeof NAVIGATION_KEYCODES): Promise<void> {
    const code = NAVIGATION_KEYCODES[button];
    await this.write(keycodeMessage(0, code));
    await this.write(keycodeMessage(1, code));
  }

  async key(key: string): Promise<void> {
    const code = ANDROID_KEYCODES[key];
    if (code === undefined) return this.write(textMessage(key));
    await this.write(keycodeMessage(0, code));
    await this.write(keycodeMessage(1, code));
  }

  close(): void {
    this.video.destroy();
    this.control.destroy();
    this.server.kill();
    void run('adb', ['-s', this.serial, 'forward', '--remove', `tcp:${this.port}`]).catch(
      () => undefined,
    );
  }

  private read(): void {
    const parser = new VideoStreamParser(false);
    this.video.on('data', (chunk: Buffer) => {
      for (const event of parser.push(chunk)) {
        if (event.type === 'session') this.size = { width: event.width, height: event.height };
        else this.queue(event.config, event.key, event.data);
      }
    });
    this.video.on('error', () => undefined);
    this.video.resume();
    this.control.on('data', () => undefined);
    this.control.on('error', () => undefined);
  }

  // Keeps decodable history: on overflow, restart from the latest key frame with the
  // last codec configuration in front of it.
  private queue(config: boolean, key: boolean, data: Uint8Array): void {
    if (config) this.config = data;
    this.packets.push({ sequence: ++this.sequence, config, key, data });
    if (this.packets.length <= MAX_QUEUED_PACKETS) return;
    const lastKey = this.packets.map((packet) => packet.key).lastIndexOf(true);
    this.packets.splice(0, Math.max(0, lastKey));
    if (this.config && !this.packets[0]?.config)
      this.packets.unshift({
        sequence: this.packets[0]?.sequence ?? 0,
        config: true,
        key: false,
        data: this.config,
      });
  }

  private write(message: Buffer): Promise<void> {
    return new Promise((resolve, reject) =>
      this.control.write(message, (error) => (error ? reject(error) : resolve())),
    );
  }
}

function connectSocket(port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => resolve(socket));
    socket.once('error', reject);
  });
}

// With a forward tunnel the connection succeeds before the server listens and is then
// closed; only the dummy byte proves the server accepted it. It is consumed here.
async function connectWhenReady(port: number): Promise<Socket> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const socket = await connectSocket(port).catch(() => undefined);
    if (socket && (await dummyByte(socket))) return socket;
    socket?.destroy();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('The scrcpy server did not start on the device.');
}

function dummyByte(socket: Socket): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(false), 500);
    const finish = (ready: boolean): void => {
      clearTimeout(timer);
      socket.removeAllListeners('data');
      socket.pause();
      resolve(ready);
    };
    socket.once('data', (chunk: Buffer) => {
      if (chunk.length > 1) socket.unshift(chunk.subarray(1));
      finish(true);
    });
    socket.once('close', () => finish(false));
  });
}
