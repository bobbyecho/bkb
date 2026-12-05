import { describe, expect, it } from 'vitest';
import {
  adapterCoverage,
  cachePolicySummary,
  estimateDecodedBytes,
  formatSeconds,
  imageFactRows,
  oversizeRatio,
} from '../apps/desktop/src/renderer/network-image';
import { formatBytes } from '../apps/desktop/src/renderer/network-body';
import type { ImageLoad, NetworkRow } from '../packages/protocol/src';

function imageRow(end: object = {}, load?: Partial<ImageLoad>): NetworkRow {
  return {
    id: 'r',
    start: { phase: 'start', transport: 'android-okhttp', url: 'https://cdn/a.jpg' },
    end: { phase: 'end', outcome: 'response', boundary: 'load', ...end },
    latest: { phase: 'end' },
    status: '200',
    ...(load
      ? {
          load: {
            kind: 'image-load',
            url: 'https://cdn/a.jpg',
            startedAt: 1,
            endedAt: 2,
            library: { id: 'glide', version: '5.0.5' },
            ...load,
          },
        }
      : {}),
  } as unknown as NetworkRow;
}

function facts(row: NetworkRow): Record<string, string> {
  return Object.fromEntries(imageFactRows(row).map((fact) => [fact.label, fact.value]));
}

describe('byte and time formatting', () => {
  it('formats sizes the way the body box does and lifetimes in whole units', () => {
    expect([512, 182 * 1024, 4.1 * 1024 * 1024].map(formatBytes)).toEqual([
      '512 B',
      '182 KB',
      '4.1 MB',
    ]);
    expect([30, 90, 600, 3600, 7200, 172800].map(formatSeconds)).toEqual([
      '30 s',
      '90 s',
      '10 min',
      '1 h',
      '2 h',
      '2 days',
    ]);
  });
});

describe('oversize and decoded memory', () => {
  it('estimates the decoded bitmap as width x height x 4 bytes', () => {
    expect(estimateDecodedBytes({ width: 1200, height: 900 })).toBe(4320000);
  });

  it('compares the natural size with the size shown, per side and in pixels', () => {
    expect(oversizeRatio({ width: 1200, height: 900 }, { width: 400, height: 300 })).toEqual({
      linear: 3,
      pixels: 9,
    });
    expect(oversizeRatio({ width: 800, height: 800 }, { width: 800, height: 400 })?.linear).toBe(2);
    expect(oversizeRatio({ width: 100, height: 100 }, { width: 0, height: 10 })).toBeUndefined();
  });
});

describe('cache policy summary', () => {
  it('reports what the headers say, with the lifetime from max-age', () => {
    expect(
      cachePolicySummary({
        'Cache-Control': 'public, max-age=3600',
        ETag: '"a1"',
        Age: '120',
      }),
    ).toBe('Cache-Control public, max-age=3600; ETag "a1"; Age 2 min; cacheable for 1 h');
  });

  it('says so when there is no cache header and handles no-store and no-cache', () => {
    expect(cachePolicySummary({})).toBe('None (no cache headers)');
    expect(cachePolicySummary(undefined)).toBe('None (no cache headers)');
    expect(cachePolicySummary({ 'cache-control': 'no-store' })).toBe(
      'Cache-Control no-store; not stored',
    );
    expect(cachePolicySummary({ 'cache-control': 'no-cache, max-age=60' })).toBe(
      'Cache-Control no-cache, max-age=60; revalidated on every use',
    );
    expect(cachePolicySummary({ expires: 'Thu, 01 Jan 2099 00:00:00 GMT' })).toBe(
      'Expires Thu, 01 Jan 2099 00:00:00 GMT',
    );
  });
});

describe('image fact rows', () => {
  const image = { format: 'jpeg', mime: 'image/jpeg', width: 1200, height: 900, animated: false };

  it('shows file facts, the decoded estimate and no Shown at without an adapter report', () => {
    const rows = facts(
      imageRow({ image, bytes: 182 * 1024, ttfbMs: 88, durationMs: 212, protocol: 'h2' }),
    );
    expect(rows).toMatchObject({
      Format: 'JPEG',
      'Natural size': '1200 x 900 px',
      Animated: 'No',
      'File size': '182 KB',
      'Decoded in memory': '~4.1 MB',
      Protocol: 'h2',
      'Time to headers': '88.0 ms',
      'Time to last byte': '212.0 ms',
    });
    expect(rows).not.toHaveProperty('Shown at');
    expect(rows).not.toHaveProperty('Oversize');
    expect(rows).not.toHaveProperty('Alpha');
  });

  it('adds Shown at, the oversize ratio and the measured decoded size from the adapter report', () => {
    const row = imageRow(
      { image },
      { target: { width: 400, height: 300 }, decoded: { width: 400, height: 300, bytes: 480000 } },
    );
    const list = imageFactRows(row);
    expect(facts(row)).toMatchObject({
      'Shown at': '400 x 300 px',
      Oversize: '3x',
      'Decoded in memory': '469 KB',
      Library: 'Glide 5.0.5',
    });
    expect(list.find((fact) => fact.label === 'Decoded in memory')?.note).toBe('measured by Glide');
    expect(list.find((fact) => fact.label === 'Oversize')?.note).toBe(
      'decodes 9x the pixels shown',
    );
  });

  it('labels the estimate as an estimate and never invents unknown values', () => {
    const list = imageFactRows(imageRow({ image: { width: 10, height: 10 } }));
    expect(list.find((fact) => fact.label === 'Decoded in memory')?.note).toContain('estimate');
    const bare = facts(imageRow({ boundary: 'headers' }));
    expect(bare).toMatchObject({
      Format: 'Unavailable',
      'Natural size': 'Unavailable',
      'File size': 'Unavailable',
      'Time to last byte': 'Unavailable',
    });
    expect(bare).not.toHaveProperty('Decoded in memory');
  });

  it('takes the format from the content type for a JavaScript response and lists redirects', () => {
    const row = imageRow({
      boundary: 'headers',
      durationMs: 40,
      response: {
        headers: { 'content-type': 'image/webp' },
        body: { state: 'omitted', reason: '' },
      },
      redirects: [{ url: 'https://cdn/old.jpg', status: 301 }],
    });
    expect(facts(row)).toMatchObject({
      Format: 'image/webp',
      Redirects: '301 https://cdn/old.jpg',
      'Time to headers': '40.0 ms',
    });
  });
});

describe('adapter coverage lines', () => {
  it('keeps the entries that name an image library', () => {
    const apis = [
      { api: 'global fetch', reason: 'a' },
      { api: 'Fresco 2.5.0', reason: 'hooked' },
      { api: 'glide 5.0.5', reason: 'detected, OkHttp level only' },
      { api: 'Custom HTTP clients', reason: 'b' },
    ];
    expect(adapterCoverage(apis).map((entry) => entry.api)).toEqual([
      'Fresco 2.5.0',
      'glide 5.0.5',
    ]);
    expect(adapterCoverage(undefined)).toEqual([]);
  });
});
