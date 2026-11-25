import {
  DEFAULT_NETWORK_BODY_LIMIT_MB,
  NETWORK_BODY_ARRIVING,
  NETWORK_BODY_GONE,
  NETWORK_BODY_READ_CHARACTERS,
} from '@bkb/protocol';
import type { NetworkBodyChunk, NetworkBodyReply, NetworkBodyRequest, Target } from '@bkb/protocol';

type BodyKind = NetworkBodyChunk['kind'] & string;

interface KeptBody {
  kind: BodyKind;
  workspaceId: string;
  targetId: string;
  parts: string[];
  text: string | undefined;
  bytes: number;
}

const MEGABYTE = 1024 * 1024;

// Full network bodies and long console values the apps sent, kept in memory for the detail and Copy. One cap for all of them (a desktop
// preference, 100 MB by default), oldest evicted first; no cap per body, so the body still
// arriving is never evicted to make room for itself. A body belongs to the runtime that sent it.
export class NetworkBodyStore {
  private readonly bodies = new Map<string, KeptBody>();
  private bytes = 0;
  private limitBytes = DEFAULT_NETWORK_BODY_LIMIT_MB * MEGABYTE;

  setLimit(megabytes: number): void {
    this.limitBytes = megabytes * MEGABYTE;
    this.evict(undefined);
  }

  get retainedBytes(): number {
    return this.bytes;
  }

  receive(target: Target, chunk: NetworkBodyChunk): void {
    const key = bodyKey(target.id, chunk.bodyId);
    let body = this.bodies.get(key);
    if (chunk.index === 0) {
      this.remove(key);
      body = {
        kind: chunk.kind ?? 'network',
        workspaceId: target.workspaceId,
        targetId: target.id,
        parts: [],
        text: undefined,
        bytes: 0,
      };
      this.bodies.set(key, body);
    }
    // A part out of order (a lost frame) leaves nothing usable.
    if (!body || body.text !== undefined || body.parts.length !== chunk.index) {
      this.remove(key);
      return;
    }
    const bytes = Buffer.byteLength(chunk.text);
    body.parts.push(chunk.text);
    body.bytes += bytes;
    this.bytes += bytes;
    if (chunk.last) {
      body.text = body.parts.join('');
      body.parts = [];
    }
    this.evict(key);
  }

  read(request: NetworkBodyRequest): NetworkBodyReply {
    const body = this.bodies.get(bodyKey(request.targetId, request.bodyId));
    if (!body || body.workspaceId !== request.workspaceId) throw new Error(NETWORK_BODY_GONE);
    if (body.text === undefined) throw new Error(NETWORK_BODY_ARRIVING);
    const text = body.text.slice(request.offset, request.offset + NETWORK_BODY_READ_CHARACTERS);
    return {
      text,
      length: body.text.length,
      done: request.offset + text.length >= body.text.length,
    };
  }

  // A runtime that closed keeps its finished bodies; parts of an unfinished one are useless.
  dropUnfinished(targetId: string): void {
    for (const [key, body] of this.bodies)
      if (body.targetId === targetId && body.text === undefined) this.remove(key);
  }

  // `kind` limits the removal to Network bodies or to long console values.
  removeTarget(targetId: string, kind?: BodyKind): void {
    for (const [key, body] of this.bodies)
      if (body.targetId === targetId && (!kind || body.kind === kind)) this.remove(key);
  }

  removeWorkspace(workspaceId: string, kind?: BodyKind): void {
    for (const [key, body] of this.bodies)
      if (body.workspaceId === workspaceId && (!kind || body.kind === kind)) this.remove(key);
  }

  private evict(keep: string | undefined): void {
    for (const key of [...this.bodies.keys()]) {
      if (this.bytes <= this.limitBytes) return;
      if (key !== keep) this.remove(key);
    }
  }

  private remove(key: string): void {
    const body = this.bodies.get(key);
    if (!body) return;
    this.bytes -= body.bytes;
    this.bodies.delete(key);
  }
}

function bodyKey(targetId: string, bodyId: string): string {
  return JSON.stringify([targetId, bodyId]);
}
