import type { LiveFrame, LiveVideoPacket } from '@bkb/protocol';

// "avc1.PPCCLL" from the first SPS NAL unit (type 7) of an Annex B configuration.
export function codecFromSps(config: Uint8Array): string | undefined {
  for (let index = 0; index + 4 < config.length; index++) {
    const startCode =
      config[index] === 0 && config[index + 1] === 0 && config[index + 2] === 1 ? 3 : 0;
    if (!startCode) continue;
    const header = index + startCode;
    if (((config[header] ?? 0) & 0x1f) !== 7) continue;
    const hex = (value: number | undefined): string => (value ?? 0).toString(16).padStart(2, '0');
    return 'avc1.' + hex(config[header + 1]) + hex(config[header + 2]) + hex(config[header + 3]);
  }
  return undefined;
}

// Paints live frames on a canvas: RGBA directly, H.264 through WebCodecs.
export class LiveDecoder {
  private decoder: VideoDecoder | undefined;
  private config: Uint8Array | undefined;
  private codec = '';
  private keySeen = false;
  private timestamp = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  push(frame: LiveFrame): void {
    if (frame.kind === 'jpeg') {
      void createImageBitmap(new Blob([new Uint8Array(frame.data)], { type: 'image/jpeg' }))
        .then((bitmap) => {
          this.resize(bitmap.width, bitmap.height);
          this.context()?.drawImage(bitmap, 0, 0);
          bitmap.close();
        })
        .catch(() => undefined);
      return;
    }
    if (frame.kind === 'rgba') {
      this.resize(frame.width, frame.height);
      const pixels = new Uint8ClampedArray(frame.data);
      this.context()?.putImageData(new ImageData(pixels, frame.width, frame.height), 0, 0);
      return;
    }
    for (const packet of frame.packets) this.decode(packet);
  }

  close(): void {
    if (this.decoder?.state !== 'closed') this.decoder?.close();
    this.decoder = undefined;
  }

  private decode(packet: LiveVideoPacket): void {
    if (packet.config) {
      this.config = packet.data;
      const codec = codecFromSps(packet.data);
      if (codec && codec !== this.codec) this.configure(codec);
      return;
    }
    const decoder = this.decoder;
    if (!decoder || decoder.state !== 'configured') return;
    if (!packet.key && !this.keySeen) return;
    this.keySeen ||= packet.key;
    const data = packet.key && this.config ? concat(this.config, packet.data) : packet.data;
    this.timestamp += 33333;
    decoder.decode(
      new EncodedVideoChunk({
        type: packet.key ? 'key' : 'delta',
        timestamp: this.timestamp,
        data,
      }),
    );
  }

  private configure(codec: string): void {
    this.close();
    this.codec = codec;
    this.keySeen = false;
    this.decoder = new VideoDecoder({
      output: (frame) => {
        this.resize(frame.displayWidth, frame.displayHeight);
        this.context()?.drawImage(frame, 0, 0);
        frame.close();
      },
      error: () => {
        this.codec = '';
        this.keySeen = false;
      },
    });
    this.decoder.configure({ codec, optimizeForLatency: true });
  }

  private resize(width: number, height: number): void {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
  }

  private context(): CanvasRenderingContext2D | null {
    return this.canvas.getContext('2d');
  }
}

function concat(first: Uint8Array, second: Uint8Array): Uint8Array {
  const joined = new Uint8Array(first.length + second.length);
  joined.set(first, 0);
  joined.set(second, first.length);
  return joined;
}
