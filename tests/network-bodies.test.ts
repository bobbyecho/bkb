import { describe, expect, it } from 'vitest';
import { bodyPreview, textPrefix } from '../packages/sdk/src/network/privacy';
import { prepareNetworkEvent } from '../packages/sdk/src/network/full-bodies';
import { BodyQueue } from '../packages/sdk/src/body-queue';
import { NetworkBodyStore } from '../packages/agent/src/network-bodies';
import {
  NETWORK_BODY_FRAME_BYTES,
  NETWORK_BODY_GONE,
  NETWORK_BODY_ARRIVING,
  NETWORK_PREVIEW_BYTES,
  networkBodyChunkSchema,
} from '../packages/protocol/src';
import type { NetworkEvent, Target } from '../packages/protocol/src';

const bytes = (text: string): number => Buffer.byteLength(text);

describe('network body preview', () => {
  it('keeps a short body whole and reports its UTF-8 size', () => {
    expect(bodyPreview('héllo')).toEqual({
      state: 'captured',
      reason: 'Text',
      value: 'héllo',
      size: 6,
      truncated: false,
    });
  });

  it('cuts a long body at 32 KB without splitting a character and gives it an id', () => {
    const text = 'a'.repeat(NETWORK_PREVIEW_BYTES - 1) + '😀' + 'b'.repeat(1000);
    const body = bodyPreview(text);
    expect(body.value).toBe('a'.repeat(NETWORK_PREVIEW_BYTES - 1));
    expect(body.size).toBe(bytes(text));
    expect(body.truncated).toBe(true);
    expect(body.bodyId).toEqual(expect.any(String));
    expect(textPrefix('😀😀', 5)).toBe('😀');
  });

  it('omits bodies that are not text', () => {
    expect(bodyPreview(undefined)).toMatchObject({ state: 'omitted', reason: 'No body' });
    expect(bodyPreview(new Uint8Array(4)).state).toBe('omitted');
  });
});

function endEvent(response: string): NetworkEvent {
  return {
    version: 1,
    requestId: 'r1',
    transport: 'xhr',
    timestamp: 1,
    method: 'GET',
    url: 'http://host/items',
    phase: 'end',
    outcome: 'response',
    boundary: 'load',
    status: 200,
    response: { headers: {}, body: bodyPreview(response) },
  };
}

describe('network event preparation', () => {
  it('sends a full body that the preview does not cover', () => {
    const text = JSON.stringify({ rows: 'x'.repeat(80000) });
    const prepared = prepareNetworkEvent(endEvent(text));
    expect(prepared.bodies).toHaveLength(1);
    expect(prepared.bodies[0]?.text).toBe(text);
    expect(bytes(JSON.stringify(prepared.payload))).toBeLessThanOrEqual(56000);
  });

  it('shortens a preview that JSON escaping makes too large for one event', () => {
    const text = '"'.repeat(30000);
    expect(bodyPreview(text).truncated).toBe(false);
    const prepared = prepareNetworkEvent(endEvent(text));
    expect(bytes(JSON.stringify(prepared.payload))).toBeLessThanOrEqual(56000);
    expect(prepared.bodies[0]?.text).toBe(text);
    expect(prepared.payload).toMatchObject({ response: { body: { truncated: true } } });
  });

  it('sends nothing more for a body that fits', () => {
    expect(prepareNetworkEvent(endEvent('{"ok":true}')).bodies).toEqual([]);
  });
});

describe('body queue', () => {
  it('splits a body into frames under the frame limit that join to the text', () => {
    const queue = new BodyQueue();
    const text = 'é"'.repeat(150000) + '😀'.repeat(20000);
    queue.add('b1', text);
    const parts: string[] = [];
    let frame = queue.next();
    let index = 0;
    while (frame !== undefined) {
      expect(bytes(frame)).toBeLessThanOrEqual(NETWORK_BODY_FRAME_BYTES);
      const chunk = networkBodyChunkSchema.parse(JSON.parse(frame));
      expect(chunk.index).toBe(index++);
      parts.push(chunk.text);
      frame = queue.next();
      if (frame === undefined) expect(chunk.last).toBe(true);
    }
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.join('')).toBe(text);
  });

  it('drops the oldest body that has not started when it is full, and restarts after a reconnect', () => {
    const queue = new BodyQueue();
    queue.add('first', 'x'.repeat(300000));
    const firstFrame = JSON.parse(queue.next() ?? '{}') as { bodyId: string };
    expect(firstFrame.bodyId).toBe('first');
    for (let index = 0; index < 32; index++) queue.add('body-' + index, 'y');
    expect(queue.dropped).toBe(1);
    queue.restart();
    expect(JSON.parse(queue.next() ?? '{}')).toMatchObject({ bodyId: 'first', index: 0 });
  });
});

function target(id: string, workspaceId = 'w1'): Target {
  return { id, workspaceId } as Target;
}

describe('agent body store', () => {
  const chunk = (bodyId: string, text: string, index = 0, last = true) => ({
    type: 'network-body' as const,
    bodyId,
    index,
    last,
    text,
  });

  it('joins the parts of a body and reads it back in parts', () => {
    const store = new NetworkBodyStore();
    store.receive(target('t1'), chunk('b', 'a'.repeat(70000), 0, false));
    expect(() => store.read({ workspaceId: 'w1', targetId: 't1', bodyId: 'b', offset: 0 })).toThrow(
      NETWORK_BODY_ARRIVING,
    );
    store.receive(target('t1'), chunk('b', 'b'.repeat(10), 1, true));
    const first = store.read({ workspaceId: 'w1', targetId: 't1', bodyId: 'b', offset: 0 });
    expect(first).toMatchObject({ length: 70010, done: false });
    const second = store.read({
      workspaceId: 'w1',
      targetId: 't1',
      bodyId: 'b',
      offset: first.text.length,
    });
    expect(first.text + second.text).toBe('a'.repeat(70000) + 'b'.repeat(10));
    expect(second.done).toBe(true);
  });

  it('evicts the oldest bodies first when the cap is reached, never the arriving one', () => {
    const store = new NetworkBodyStore();
    store.setLimit(25);
    const megabytes = (count: number): string => 'z'.repeat(count * 1024 * 1024);
    store.receive(target('t1'), chunk('old', megabytes(10)));
    store.receive(target('t1'), chunk('middle', megabytes(10)));
    store.receive(target('t1'), chunk('new', megabytes(10)));
    const read = (bodyId: string) => () =>
      store.read({ workspaceId: 'w1', targetId: 't1', bodyId, offset: 0 });
    expect(read('old')).toThrow(NETWORK_BODY_GONE);
    expect(read('middle')).not.toThrow();
    store.receive(target('t1'), chunk('huge', megabytes(30)));
    expect(read('middle')).toThrow(NETWORK_BODY_GONE);
    expect(read('huge')).not.toThrow();
  });

  it('drops a body whose parts arrive out of order', () => {
    const store = new NetworkBodyStore();
    store.receive(target('t1'), chunk('b', 'a', 0, false));
    store.receive(target('t1'), chunk('b', 'c', 2, true));
    expect(store.retainedBytes).toBe(0);
  });

  it('keeps a body to the runtime and workspace that sent it', () => {
    const store = new NetworkBodyStore();
    store.receive(target('t1', 'w1'), chunk('b', 'secret'));
    expect(() => store.read({ workspaceId: 'w2', targetId: 't1', bodyId: 'b', offset: 0 })).toThrow(
      NETWORK_BODY_GONE,
    );
    expect(() => store.read({ workspaceId: 'w1', targetId: 't2', bodyId: 'b', offset: 0 })).toThrow(
      NETWORK_BODY_GONE,
    );
    store.removeWorkspace('w1');
    expect(store.retainedBytes).toBe(0);
  });
});
