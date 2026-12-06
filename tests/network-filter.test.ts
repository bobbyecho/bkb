import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NETWORK_FILTER,
  countKinds,
  filterRows,
  isDevServerRow,
  isFetchRow,
  rowSizeBytes,
} from '../apps/desktop/src/renderer/network-filter';
import type { NetworkFilter } from '../apps/desktop/src/renderer/network-filter';
import type { NetworkEvent, NetworkRow } from '../packages/protocol/src';

interface RowOptions {
  id: string;
  transport?: 'fetch' | 'xhr' | 'android-okhttp';
  url?: string;
  contentType?: string;
  hint?: 'image';
  status?: number;
  outcome?: 'response' | 'error';
  durationMs?: number;
  bodySize?: number;
  bytes?: number;
}

function row(options: RowOptions): NetworkRow {
  const common = {
    version: 1,
    requestId: options.id,
    transport: options.transport ?? 'fetch',
    timestamp: 1,
    method: 'GET',
    url: options.url ?? 'https://api.test/' + options.id,
  } as const;
  const start = { ...common, phase: 'start', ...(options.hint ? { hint: options.hint } : {}) };
  const end = {
    ...common,
    phase: 'end',
    outcome: options.outcome ?? 'response',
    boundary: 'headers',
    status: options.status ?? 200,
    ...(options.durationMs === undefined ? {} : { durationMs: options.durationMs }),
    ...(options.bytes === undefined ? {} : { bytes: options.bytes }),
    response: {
      headers: options.contentType ? { 'content-type': options.contentType } : {},
      body:
        options.bodySize === undefined
          ? { state: 'omitted', reason: 'Binary' }
          : { state: 'captured', reason: 'Text', value: 'x', size: options.bodySize },
    },
  };
  return {
    id: options.id,
    start: start as NetworkEvent as NetworkRow['start'],
    end: end as NetworkEvent as NetworkRow['end'],
    latest: end as NetworkEvent,
    status: String(options.status ?? 200),
  } as NetworkRow;
}

const rows = [
  row({ id: 'json', transport: 'xhr', contentType: 'application/json', durationMs: 50 }),
  row({ id: 'fetched-image', contentType: 'image/png', durationMs: 90, bodySize: 400 }),
  row({
    id: 'native-image',
    transport: 'android-okhttp',
    hint: 'image',
    durationMs: 30,
    bytes: 9000,
  }),
  row({ id: 'native-other', transport: 'android-okhttp', contentType: 'text/html' }),
  row({ id: 'failed', status: 503, durationMs: 10, bodySize: 5 }),
];

function ids(filter: Partial<NetworkFilter>): string[] {
  return filterRows([...rows].reverse(), { ...DEFAULT_NETWORK_FILTER, ...filter }).map((r) => r.id);
}

describe('request type filter', () => {
  it('puts fetch and xhr under Fetch/XHR, an image fetched with fetch in both lists, native rows only in All', () => {
    expect(isFetchRow(rows[0] as NetworkRow)).toBe(true);
    expect(ids({ kind: 'fetch' })).toEqual(['json', 'fetched-image', 'failed']);
    expect(ids({ kind: 'image' })).toEqual(['fetched-image', 'native-image']);
    expect(ids({ kind: 'all' })).toHaveLength(5);
  });

  it('counts every segment over all rows, whatever the search says', () => {
    expect(countKinds(rows)).toEqual({ all: 5, fetch: 3, image: 2 });
    expect(countKinds([])).toEqual({ all: 0, fetch: 0, image: 0 });
  });

  it('combines the type with the search', () => {
    expect(ids({ kind: 'image', query: 'native' })).toEqual(['native-image']);
    expect(ids({ kind: 'fetch', query: 'nothing matches' })).toEqual([]);
  });
});

describe('Metro requests', () => {
  const origin = 'http://10.0.2.2:8081';
  const at = (url: string): NetworkRow => row({ id: url, url });

  it('hides what the developer tools send to Metro and keeps its assets and other hosts', () => {
    expect(isDevServerRow(at(origin + '/symbolicate'), origin)).toBe(true);
    expect(isDevServerRow(at(origin + '/logs'), origin)).toBe(true);
    expect(isDevServerRow(at(origin + '/assets/src/logo.png?platform=android'), origin)).toBe(
      false,
    );
    expect(isDevServerRow(at('http://10.0.2.2:9000/symbolicate'), origin)).toBe(false);
    expect(isDevServerRow(at('https://api.example.com/login'), origin)).toBe(false);
  });

  it('hides nothing without a bundle origin or for a URL it cannot read', () => {
    expect(isDevServerRow(at(origin + '/symbolicate'), undefined)).toBe(false);
    expect(isDevServerRow(at('[unavailable]'), origin)).toBe(false);
  });
});

describe('size and order', () => {
  it('reads the response body size first and the native byte count second, never zero', () => {
    expect(rowSizeBytes(rows[1] as NetworkRow)).toBe(400);
    expect(rowSizeBytes(rows[2] as NetworkRow)).toBe(9000);
    expect(rowSizeBytes(rows[0] as NetworkRow)).toBeUndefined();
  });

  it('lists oldest first by default and newest first on request', () => {
    expect(ids({})).toEqual(['json', 'fetched-image', 'native-image', 'native-other', 'failed']);
    expect(ids({ order: 'newest-first' })).toEqual([
      'failed',
      'native-other',
      'native-image',
      'fetched-image',
      'json',
    ]);
  });
});
