import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NETWORK_FILTER,
  countKinds,
  filterRows,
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

  it('counts every segment over all rows, whatever the search or the status filter say', () => {
    expect(countKinds(rows)).toEqual({ all: 5, fetch: 3, image: 2 });
    expect(countKinds([])).toEqual({ all: 0, fetch: 0, image: 0 });
  });

  it('combines the type with the search and the status filter', () => {
    expect(ids({ kind: 'image', query: 'native' })).toEqual(['native-image']);
    expect(ids({ kind: 'fetch', status: 'errors' })).toEqual(['failed']);
    expect(ids({ kind: 'image', status: 'errors' })).toEqual([]);
  });
});

describe('size and sorting', () => {
  it('reads the response body size first and the native byte count second, never zero', () => {
    expect(rowSizeBytes(rows[1] as NetworkRow)).toBe(400);
    expect(rowSizeBytes(rows[2] as NetworkRow)).toBe(9000);
    expect(rowSizeBytes(rows[0] as NetworkRow)).toBeUndefined();
  });

  it('lists the largest first with unknown sizes last, and keeps the other sorts', () => {
    expect(ids({ sort: 'largest' }).slice(0, 3)).toEqual([
      'native-image',
      'fetched-image',
      'failed',
    ]);
    expect(ids({ sort: 'largest' }).slice(3).sort()).toEqual(['json', 'native-other']);
    expect(ids({ sort: 'slowest' })[0]).toBe('fetched-image');
    expect(ids({})).toEqual(['json', 'fetched-image', 'native-image', 'native-other', 'failed']);
  });
});
