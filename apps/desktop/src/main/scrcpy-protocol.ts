// Wire format for scrcpy server v5.0.1 (see assets/third-party/scrcpy). The protocol is
// internal to scrcpy and changes between versions; keep it in step with the bundled jar.

export const SCRCPY_VERSION = '5.0.1';

const INJECT_KEYCODE = 0;
const INJECT_TEXT = 1;
const INJECT_TOUCH = 2;
const BUTTON_PRIMARY = 1;
export const TOUCH_DOWN = 0;
export const TOUCH_UP = 1;
export const TOUCH_MOVE = 2;
const POINTER_ID = 0n;

export function touchMessage(
  action: number,
  x: number,
  y: number,
  width: number,
  height: number,
  pressure: number,
): Buffer {
  const message = Buffer.alloc(32);
  message.writeUInt8(INJECT_TOUCH, 0);
  message.writeUInt8(action, 1);
  message.writeBigUInt64BE(POINTER_ID, 2);
  message.writeInt32BE(Math.round(x), 10);
  message.writeInt32BE(Math.round(y), 14);
  message.writeUInt16BE(width, 18);
  message.writeUInt16BE(height, 20);
  message.writeUInt16BE(pressure >= 1 ? 0xffff : Math.round(pressure * 0x10000), 22);
  message.writeUInt32BE(action === TOUCH_UP ? 0 : BUTTON_PRIMARY, 24);
  message.writeUInt32BE(action === TOUCH_UP ? 0 : BUTTON_PRIMARY, 28);
  return message;
}

export function keycodeMessage(action: 0 | 1, keycode: number): Buffer {
  const message = Buffer.alloc(14);
  message.writeUInt8(INJECT_KEYCODE, 0);
  message.writeUInt8(action, 1);
  message.writeUInt32BE(keycode, 2);
  message.writeUInt32BE(0, 6);
  message.writeUInt32BE(0, 10);
  return message;
}

export function textMessage(text: string): Buffer {
  const bytes = Buffer.from(text, 'utf8');
  const message = Buffer.alloc(5 + bytes.length);
  message.writeUInt8(INJECT_TEXT, 0);
  message.writeUInt32BE(bytes.length, 1);
  bytes.copy(message, 5);
  return message;
}

// Android key codes for the non-printable keys the live preview forwards.
export const ANDROID_KEYCODES: Record<string, number> = {
  Backspace: 67,
  Enter: 66,
  Tab: 61,
  ArrowUp: 19,
  ArrowDown: 20,
  ArrowLeft: 21,
  ArrowRight: 22,
  Delete: 112,
};

// Android KEYCODE_BACK, KEYCODE_HOME and KEYCODE_APP_SWITCH for the on-screen navigation buttons.
export const NAVIGATION_KEYCODES = { back: 4, home: 3, recents: 187 } as const;

export type VideoEvent =
  | { type: 'session'; width: number; height: number }
  | { type: 'packet'; config: boolean; key: boolean; data: Uint8Array };

// Incremental parser for the video socket opened with tunnel_forward=true: dummy byte,
// 64-byte device name, codec id, then session and media packets.
export class VideoStreamParser {
  private buffer = Buffer.alloc(0);
  private stage: 'dummy' | 'meta' | 'codec' | 'header' | 'payload';
  private pending: { config: boolean; key: boolean; size: number } | undefined;
  codec = 0;

  // dummy=false when the caller already consumed the forward tunnel's dummy byte.
  constructor(dummy = true) {
    this.stage = dummy ? 'dummy' : 'meta';
  }

  push(chunk: Buffer): VideoEvent[] {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const events: VideoEvent[] = [];
    for (;;) {
      const event = this.next();
      if (event === undefined) return events;
      if (event) events.push(event);
    }
  }

  // Returns an event, null for a consumed preamble field, or undefined when more bytes
  // are needed.
  private next(): VideoEvent | null | undefined {
    const take = (size: number): Buffer | undefined => {
      if (this.buffer.length < size) return undefined;
      const part = this.buffer.subarray(0, size);
      this.buffer = this.buffer.subarray(size);
      return part;
    };
    if (this.stage === 'dummy') return take(1) && ((this.stage = 'meta'), null);
    if (this.stage === 'meta') return take(64) && ((this.stage = 'codec'), null);
    if (this.stage === 'codec') {
      const codec = take(4);
      if (!codec) return undefined;
      this.codec = codec.readUInt32BE(0);
      this.stage = 'header';
      return null;
    }
    if (this.stage === 'header') {
      const header = take(12);
      if (!header) return undefined;
      if ((header[0] ?? 0) & 0x80)
        return { type: 'session', width: header.readUInt32BE(4), height: header.readUInt32BE(8) };
      const flags = header[0] ?? 0;
      this.pending = {
        config: !!(flags & 0x40),
        key: !!(flags & 0x20),
        size: header.readUInt32BE(8),
      };
      this.stage = 'payload';
      return null;
    }
    const pending = this.pending;
    const payload = pending && take(pending.size);
    if (!pending || !payload) return undefined;
    this.stage = 'header';
    return {
      type: 'packet',
      config: pending.config,
      key: pending.key,
      data: new Uint8Array(payload),
    };
  }
}
