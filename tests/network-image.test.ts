import { describe, expect, it } from 'vitest';
import {
  IMAGE_LOAD_EVENT,
  NETWORK_CHANNEL,
  imageLoadSchema,
  isImageRow,
  networkEventSchema,
  networkRows,
} from '../packages/protocol/src';
import type { LogEvent, NetworkEvent, NetworkRow, Target } from '../packages/protocol/src';

const target: Target = {
  id: 'target',
  projectId: 'project',
  workspaceId: 'workspace',
  runtimeInstanceId: 'runtime',
  appId: 'app',
  name: 'App',
  source: 'sdk',
  status: 'connected',
};

let sequence = 0;
function logEvent(name: string, payload: LogEvent['payload']): LogEvent {
  sequence += 1;
  return {
    eventId: String(sequence),
    sequence,
    timestamp: sequence,
    channel: NETWORK_CHANNEL,
    name,
    kind: 'log',
    level: 'info',
    tags: {},
    source: 'sdk',
    projectId: target.projectId,
    workspaceId: target.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    payload,
  };
}

const base = { version: 1, transport: 'android-okhttp', method: 'GET' } as const;
function request(id: string, url: string, at: number, extra: object = {}): LogEvent {
  return logEvent('event', {
    ...base,
    phase: 'start',
    requestId: id,
    url,
    timestamp: at,
    ...extra,
  });
}
function response(id: string, url: string, at: number, extra: object = {}): LogEvent {
  return logEvent('event', {
    ...base,
    phase: 'end',
    requestId: id,
    url,
    timestamp: at,
    outcome: 'response',
    boundary: 'load',
    status: 200,
    ...extra,
  });
}
function load(url: string, startedAt: number, endedAt: number, extra: object = {}): LogEvent {
  return logEvent(IMAGE_LOAD_EVENT, {
    kind: 'image-load',
    url,
    startedAt,
    endedAt,
    library: { id: 'glide', version: '5.0.5' },
    ...extra,
  });
}
function headers(map: Record<string, string>) {
  return {
    headers: map,
    body: { state: 'omitted', reason: 'Native collector does not read bodies' },
  };
}
function row(start?: object, end?: object): NetworkRow {
  const parse = (value: object): NetworkEvent =>
    networkEventSchema.parse({
      ...base,
      requestId: 'r',
      timestamp: 1,
      url: 'https://h/a',
      ...value,
    });
  const startEvent = start ? parse({ phase: 'start', ...start }) : undefined;
  const endEvent = end
    ? parse({ phase: 'end', outcome: 'response', boundary: 'load', ...end })
    : undefined;
  const latest = (endEvent ?? startEvent) as NetworkEvent;
  return {
    id: 'r',
    latest,
    status: 'x',
    ...(startEvent?.phase === 'start' ? { start: startEvent } : {}),
    ...(endEvent?.phase === 'end' ? { end: endEvent } : {}),
  };
}

describe('isImageRow', () => {
  it('trusts the capture hint on either event, or image details on the end event', () => {
    expect(isImageRow(row({ hint: 'image', url: 'https://h/data' }))).toBe(true);
    expect(isImageRow(row({}, { hint: 'image', url: 'https://h/data' }))).toBe(true);
    expect(isImageRow(row({}, { image: { format: 'png' } }))).toBe(true);
  });

  it('reads the response content type before the request accept header', () => {
    const png = headers({ 'Content-Type': 'Image/PNG; charset=binary' });
    expect(isImageRow(row({}, { response: png }))).toBe(true);
    const html = { response: headers({ 'content-type': 'text/html' }) };
    expect(isImageRow(row({}, html))).toBe(false);
  });

  it('counts an accept header that starts with image/, even when the answer is an error page', () => {
    const accept = { request: headers({ accept: 'image/webp,image/*,*/*;q=0.8' }) };
    const html = { response: headers({ 'content-type': 'text/html' }) };
    expect(isImageRow(row(accept, html))).toBe(true);
    expect(isImageRow(row({ request: headers({ accept: 'application/json, image/png' }) }))).toBe(
      false,
    );
  });

  it('uses the URL extension only while no response exists and the request names no accept', () => {
    expect(isImageRow(row({ url: 'https://h/p/1.JPG?w=400#x' }))).toBe(true);
    expect(isImageRow(row({ url: 'https://h/p/1.jpg' }, { url: 'https://h/p/1.jpg' }))).toBe(false);
    const json = { url: 'https://h/p/1.jpg', request: headers({ accept: 'application/json' }) };
    expect(isImageRow(row(json))).toBe(false);
    expect(isImageRow(row({ url: 'https://h/images/list?format=.png' }))).toBe(false);
  });

  it('counts a row whose load an image library reported, whatever the response says', () => {
    const served = row({}, { response: headers({ 'cache-control': 'no-store' }) });
    expect(isImageRow(served)).toBe(false);
    const load = { kind: 'image-load', url: 'https://h/a', startedAt: 0, endedAt: 2 } as const;
    expect(isImageRow({ ...served, load: { ...load, library: { id: 'fresco' } } })).toBe(true);
  });

  it('does not depend on the transport', () => {
    const fetched = row(
      { transport: 'fetch' },
      { transport: 'fetch', response: headers({ 'content-type': 'image/gif' }) },
    );
    expect(isImageRow(fetched)).toBe(true);
  });
});

describe('schema bounds', () => {
  const end = {
    ...base,
    phase: 'end',
    requestId: 'r',
    url: 'u',
    timestamp: 1,
    outcome: 'response',
    boundary: 'load',
  };
  it('accepts the new optional end fields and rejects invalid ones', () => {
    const full = {
      ...end,
      bytes: 10,
      ttfbMs: 4.5,
      protocol: 'h2',
      httpCache: 'conditional',
      redirects: [{ url: 'u2', status: 302 }],
      image: { format: 'png', width: 3, height: 4, animated: false },
    };
    expect(networkEventSchema.safeParse(full).success).toBe(true);
    for (const bad of [
      { bytes: -1 },
      { bytes: 1.5 },
      { ttfbMs: -1 },
      { httpCache: 'disk' },
      { protocol: 'x'.repeat(33) },
      { image: { width: 0 } },
      { image: { format: 'tiff' } },
      { redirects: Array.from({ length: 11 }, () => ({ url: 'u', status: 301 })) },
    ])
      expect(networkEventSchema.safeParse({ ...end, ...bad }).success).toBe(false);
  });

  it('allows 32 headers per side and rejects 33', () => {
    const many = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => ['h' + i, 'v']));
    const withHeaders = (count: number) => ({ ...end, response: headers(many(count)) });
    expect(networkEventSchema.safeParse(withHeaders(32)).success).toBe(true);
    expect(networkEventSchema.safeParse(withHeaders(33)).success).toBe(false);
  });

  it('bounds the adapter event', () => {
    const valid = {
      kind: 'image-load',
      url: 'u',
      startedAt: 1,
      endedAt: 2,
      library: { id: 'coil' },
    };
    expect(imageLoadSchema.safeParse(valid).success).toBe(true);
    expect(imageLoadSchema.safeParse({ ...valid, library: { id: 'unknown' } }).success).toBe(false);
    expect(imageLoadSchema.safeParse({ ...valid, decoded: { width: 1, height: 1 } }).success).toBe(
      false,
    );
    expect(imageLoadSchema.safeParse({ ...valid, target: { width: 0, height: 5 } }).success).toBe(
      false,
    );
    expect(imageLoadSchema.safeParse({ ...valid, error: 'x'.repeat(513) }).success).toBe(false);
  });
});

describe('image load join', () => {
  const url = 'https://cdn/p/1.jpg';
  it('attaches a load to the request of the same URL that it overlaps', () => {
    const result = networkRows(
      [
        request('a', url, 100),
        response('a', url, 300),
        load(url, 90, 320, { target: { width: 400, height: 300 } }),
      ],
      target,
    );
    expect(result.rows[0]?.load).toMatchObject({
      library: { id: 'glide' },
      target: { width: 400, height: 300 },
    });
    expect(result.unmatchedLoads).toBe(0);
  });

  it('matches a load to a request that has not ended yet', () => {
    const result = networkRows([request('a', url, 100), load(url, 150, 160)], target);
    expect(result.rows[0]?.load).toBeDefined();
  });

  it('does not match a different URL or a span that does not overlap', () => {
    const events = [request('a', url, 100), response('a', url, 200)];
    const other = networkRows([...events, load('https://cdn/p/2.jpg', 100, 200)], target);
    expect(other.rows[0]?.load).toBeUndefined();
    expect(other.unmatchedLoads).toBe(1);
    const late = networkRows([...events, load(url, 201, 400)], target);
    expect(late.rows[0]?.load).toBeUndefined();
    expect(late.unmatchedLoads).toBe(1);
  });

  it('gives two loads of one URL to two requests, earliest first', () => {
    const events = [
      request('a', url, 100),
      response('a', url, 200),
      request('b', url, 150),
      response('b', url, 260),
      load(url, 160, 240, { error: 'second' }),
      load(url, 90, 210, { error: 'first' }),
    ];
    const rows = networkRows(events, target).rows;
    expect(rows.find((item) => item.id === 'a')?.load?.error).toBe('first');
    expect(rows.find((item) => item.id === 'b')?.load?.error).toBe('second');
  });

  it('drops a load that finds every request claimed and counts it', () => {
    const events = [
      request('a', url, 100),
      response('a', url, 200),
      load(url, 100, 200),
      load(url, 120, 200),
    ];
    const result = networkRows(events, target);
    expect(result.rows).toHaveLength(1);
    expect(result.unmatchedLoads).toBe(1);
  });

  it('never turns a load into a row and ignores a malformed one', () => {
    const result = networkRows(
      [load(url, 1, 2), logEvent(IMAGE_LOAD_EVENT, { kind: 'image-load' })],
      target,
    );
    expect(result.rows).toEqual([]);
    expect(result.unmatchedLoads).toBe(1);
  });
});
