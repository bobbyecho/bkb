import { utf8Bytes } from './environment';
import { NETWORK_BODY_FRAME_BYTES } from '../../protocol/src/network-provider';

export type BodyKind = 'network' | 'log';

interface PendingBody {
  bodyId: string;
  kind: BodyKind;
  text: string;
  offset: number;
  index: number;
}

// The queue holds references to texts the app already has in memory; these bounds keep it from
// holding on to them for long when BKB is not reading.
const MAX_BODIES = 32;
const MAX_CHARACTERS = 64 * 1024 * 1024;

// Full network bodies and long console values waiting for the agent, apart from the log event queue so a large body
// never pushes logs out. When it is full, the oldest body that has not started is dropped.
export class BodyQueue {
  private bodies: PendingBody[] = [];
  private characters = 0;
  dropped = 0;

  get size(): number {
    return this.bodies.length;
  }

  add(bodyId: string, text: string, kind: BodyKind = 'network'): void {
    this.bodies.push({ bodyId, kind, text, offset: 0, index: 0 });
    this.characters += text.length;
    while (
      this.bodies.length > 1 &&
      (this.bodies.length > MAX_BODIES || this.characters > MAX_CHARACTERS)
    ) {
      const first = this.bodies[0];
      const victim = first && first.offset === 0 ? 0 : 1;
      const [removed] = this.bodies.splice(victim, 1);
      if (removed) this.characters -= removed.text.length;
      this.dropped++;
    }
  }

  // The next frame of the oldest body, as JSON text, or undefined when the queue is empty.
  next(): string | undefined {
    const body = this.bodies[0];
    if (!body) return undefined;
    const { frame, end } = bodyFrame(body);
    body.offset = end;
    body.index++;
    if (end >= body.text.length) {
      this.bodies.shift();
      this.characters -= body.text.length;
    }
    return frame;
  }

  // A new connection starts the body being sent again; the agent drops unfinished parts.
  restart(): void {
    const body = this.bodies[0];
    if (!body) return;
    body.offset = 0;
    body.index = 0;
  }

  clear(): void {
    this.dropped += this.bodies.length;
    this.bodies = [];
    this.characters = 0;
  }
}

function encode(body: PendingBody, end: number): string {
  return JSON.stringify({
    type: 'network-body',
    ...(body.kind === 'log' ? { kind: body.kind } : {}),
    bodyId: body.bodyId,
    index: body.index,
    last: end >= body.text.length,
    text: body.text.slice(body.offset, end),
  });
}

// As many characters as fit in one frame (halving while the encoded frame is too large),
// without splitting a surrogate pair.
function bodyFrame(body: PendingBody): { frame: string; end: number } {
  let length = Math.min(body.text.length - body.offset, NETWORK_BODY_FRAME_BYTES - 256);
  for (;;) {
    let end = body.offset + length;
    const last = body.text.charCodeAt(end - 1);
    if (end < body.text.length && length > 1 && last >= 0xd800 && last <= 0xdbff) end--;
    const frame = encode(body, end);
    if (length <= 1 || utf8Bytes(frame) <= NETWORK_BODY_FRAME_BYTES) return { frame, end };
    length = Math.floor(length / 2);
  }
}
