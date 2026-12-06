import { afterEach, describe, expect, it, vi } from 'vitest';
import { installAndroidNetworkCapture } from '../packages/sdk/src/network';
import type { ImageLoad, NetworkCapture, NetworkEvent } from '../packages/sdk/src/network';
import { headerPreview } from '../packages/sdk/src/network/privacy';
import { nativeItems } from '../packages/sdk/src/network/native-event';
import { networkEventSchema, networkRows } from '../packages/protocol/src';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import { createNetworkReporter } from '../packages/sdk/src/network';
import { fixtureProject } from './project-harness';

const captures: Array<Pick<NetworkCapture, 'dispose'>> = [];
afterEach(() => captures.splice(0).forEach((capture) => capture.dispose()));

function bridge() {
  let receive: ((value: unknown) => void) | undefined;
  const events: NetworkEvent[] = [];
  const loads: ImageLoad[] = [];
  const capture = installAndroidNetworkCapture({
    enabled: true,
    bridge: { version: 1, start: vi.fn(), stop: vi.fn() },
    subscribe: (callback) => {
      receive = callback;
      return () => undefined;
    },
    onEvent: (event) => events.push(event),
    onImageLoad: (load) => loads.push(load),
  });
  captures.push(capture);
  return { send: (value: unknown) => receive?.(value), events, loads };
}

const start = {
  phase: 'start',
  requestId: 'n1',
  timestamp: 10,
  method: 'get',
  url: 'https://cdn/a.jpg?sig=1',
};
const end = { phase: 'end', requestId: 'n1', timestamp: 90, outcome: 'response', status: 200 };

describe('native bridge payload', () => {
  it('reports every field of a full image request and passes the wire schema', () => {
    const native = bridge();
    native.send({
      batch: [
        { ...start, hint: 'image', requestHeaders: { Accept: 'image/webp', Cookie: 'a=b' } },
        {
          ...end,
          durationMs: 80,
          ttfbMs: 30,
          bytes: 1234,
          boundary: 'load',
          protocol: 'h2',
          httpCache: 'network',
          redirects: [{ url: 'https://cdn/old.jpg', status: 301 }],
          responseUrl: 'https://cdn/a.jpg?sig=1',
          redirected: true,
          responseHeaders: { 'Content-Type': 'image/jpeg' },
          image: {
            mime: 'image/jpeg',
            format: 'jpeg',
            width: 1200,
            height: 900,
            animated: false,
            hasAlpha: false,
          },
        },
      ],
    });
    expect(native.events).toHaveLength(2);
    expect(native.events[0]).toMatchObject({
      hint: 'image',
      method: 'GET',
      url: start.url,
      transport: 'android-okhttp',
    });
    expect(native.events[0]).toMatchObject({
      request: { headers: { accept: 'image/webp', cookie: 'a=b' } },
    });
    expect(native.events[1]).toMatchObject({
      boundary: 'load',
      ttfbMs: 30,
      bytes: 1234,
      protocol: 'h2',
      httpCache: 'network',
      redirected: true,
    });
    expect(native.events[1]).toMatchObject({
      response: {
        headers: { 'content-type': 'image/jpeg' },
        body: { state: 'omitted', reason: 'Native collector does not read bodies' },
      },
    });
    for (const event of native.events)
      expect(networkEventSchema.safeParse(event).success).toBe(true);
  });
});

describe('native bridge payload, older and partial items', () => {
  it('still accepts a single old-style item and keeps boundary headers for a response', () => {
    const native = bridge();
    native.send(start);
    native.send({ ...end, durationMs: 5 });
    expect(native.events).toMatchObject([
      { phase: 'start' },
      { phase: 'end', boundary: 'headers', durationMs: 5 },
    ]);
    expect(native.events[0]).not.toHaveProperty('request');
    expect(native.events[1]).not.toHaveProperty('responseUrl');
  });

  it('keeps the failure message of a failed request and passes the wire schema', () => {
    const native = bridge();
    native.send(start);
    native.send({ ...end, outcome: 'error', status: undefined, error: 'x'.repeat(600) });
    const failed = native.events[1];
    expect(failed).toMatchObject({ phase: 'end', outcome: 'error', error: 'x'.repeat(512) });
    expect(networkEventSchema.safeParse(failed).success).toBe(true);
  });

  it('forwards image-load items and drops invalid ones', () => {
    const native = bridge();
    const good = {
      kind: 'image-load',
      url: 'https://cdn/a.jpg',
      startedAt: 5,
      endedAt: 95,
      library: { id: 'fresco', version: '2.5.0' },
      target: { width: 400, height: 300 },
      decoded: { width: 400, height: 300, bytes: 480000 },
      error: 'boom',
    };
    native.send({
      batch: [good, { ...good, endedAt: 1 }, { ...good, url: 5 }, { kind: 'image-load' }],
    });
    expect(native.loads).toEqual([good]);
    expect(native.events).toEqual([]);
  });

  it('maps an unknown library to other and drops half-known sizes', () => {
    const native = bridge();
    native.send({
      kind: 'image-load',
      url: 'u',
      startedAt: 1,
      endedAt: 2,
      library: { id: 'mystery' },
      target: { width: 10, height: 0 },
      decoded: { width: 4, height: 4 },
    });
    expect(native.loads).toEqual([
      { kind: 'image-load', url: 'u', startedAt: 1, endedAt: 2, library: { id: 'other' } },
    ]);
  });
});

describe('malformed native input', () => {
  it('drops invalid fields instead of replacing them with zero', () => {
    const items = nativeItems({
      ...end,
      status: 700,
      durationMs: -1,
      ttfbMs: 'fast',
      bytes: 1.5,
      boundary: 'later',
      protocol: '',
      httpCache: 'disk',
      redirects: [{ url: 'u' }, 'x', { url: 'https://r', status: 302 }],
      responseHeaders: ['a', 'b'],
      image: { format: 'tiff', width: 0, height: -3, animated: 'no' },
    });
    const [item] = items;
    expect(item?.kind).toBe('network');
    if (item?.kind !== 'network' || item.event.phase !== 'end')
      throw new Error('Expected an end event');
    expect(item.event).toMatchObject({
      boundary: 'headers',
      redirects: [{ url: 'https://r', status: 302 }],
      response: { headers: {} },
    });
    for (const key of ['status', 'durationMs', 'ttfbMs', 'bytes', 'protocol', 'httpCache', 'image'])
      expect(item.event).not.toHaveProperty(key);
  });
});

describe('malformed native input, identity and limits', () => {
  it('skips items without a usable identity and survives hostile values', () => {
    const hostile = {
      get phase(): never {
        throw new Error('getter');
      },
    };
    expect(nativeItems(null)).toEqual([]);
    expect(nativeItems({ batch: 'x' })).toEqual([]);
    expect(nativeItems({ phase: 'start', requestId: '', timestamp: 1 })).toEqual([]);
    expect(nativeItems({ phase: 'start', requestId: 'a', timestamp: Infinity })).toEqual([]);
    expect(nativeItems({ phase: 'end', requestId: 'a', timestamp: 1, outcome: 'timeout' })).toEqual(
      [],
    );
    expect(nativeItems({ batch: [hostile, start] })).toHaveLength(1);
  });

  it('reads at most 20 items of a batch', () => {
    const batch = Array.from({ length: 30 }, (_, index) => ({ ...start, requestId: 'n' + index }));
    expect(nativeItems({ batch })).toHaveLength(20);
  });

  it('keeps the pending-start rules: duplicate starts and unknown ends are ignored', () => {
    const native = bridge();
    native.send({ batch: [start, start, { ...end, requestId: 'other' }, end] });
    expect(native.events).toMatchObject([{ phase: 'start' }, { phase: 'end' }]);
  });

  it('caps header names at 32 and cuts names and values', () => {
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, index) => ['h' + index, 'v']));
    expect(Object.keys(headerPreview(many))).toHaveLength(32);
    expect(Object.keys(headerPreview(Object.entries(many)))).toHaveLength(32);
    const cut = headerPreview({ ['N'.repeat(200)]: 'v'.repeat(300) });
    expect(Object.keys(cut)[0]).toHaveLength(128);
    expect(Object.values(cut)[0]).toHaveLength(256);
  });
});

it('carries a native image request and its library report to the agent and joins them', async () => {
  const store = new SessionStore();
  const close = await startSdkServer(store);
  const project = fixtureProject('joins');
  store.projects.set(project.workspaceId, project);
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: store.endpoint },
      app: { id: 'com.example', name: 'Images' },
    },
  });
  const reporter = createNetworkReporter(logger);
  let receive: ((value: unknown) => void) | undefined;
  const capture = installAndroidNetworkCapture({
    enabled: true,
    bridge: { version: 1, start: vi.fn(), stop: vi.fn() },
    subscribe: (callback) => {
      receive = callback;
      return () => undefined;
    },
    onEvent: reporter.onEvent,
    onImageLoad: reporter.onImageLoad,
  });
  try {
    await expect.poll(() => store.targets.size).toBe(1);
    const target = [...store.targets.values()][0];
    if (!target) throw new Error('Expected the app runtime');
    receive?.({
      batch: [
        { ...start, hint: 'image' },
        { ...end, bytes: 9, image: { format: 'webp', width: 8, height: 8 } },
        { kind: 'image-load', url: start.url, startedAt: 5, endedAt: 95, library: { id: 'glide' } },
      ],
    });
    await expect
      .poll(() => networkRows(store.snapshot().events, target).rows[0]?.load?.library.id)
      .toBe('glide');
    const result = networkRows(store.snapshot().events, target);
    expect(result.unmatchedLoads).toBe(0);
    expect(result.rows[0]?.end).toMatchObject({ bytes: 9, image: { format: 'webp' } });
  } finally {
    capture.dispose();
    logger.disconnect();
    await close();
  }
});
