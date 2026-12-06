import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  networkCells,
  sizeCell,
  timeCell,
} from '../apps/desktop/src/renderer/network-cell';
import { requestName } from '../apps/desktop/src/renderer/network-name';
import { requestType } from '../apps/desktop/src/renderer/network-type';
import { statusLabel } from '../apps/desktop/src/renderer/network-tone';
import type { NetworkRow } from '../packages/protocol/src';

interface RowShape {
  transport?: string;
  started?: boolean;
  end?: Record<string, unknown>;
  status?: string;
  load?: boolean;
}

function row({ transport = 'xhr', started = true, end, status = 'Pending', load }: RowShape = {}) {
  const start = { phase: 'start', transport };
  return {
    status,
    ...(started ? { start } : {}),
    ...(end ? { end: { phase: 'end', transport, ...end } } : {}),
    latest: { transport },
    ...(load ? { load: { kind: 'image-load' } } : {}),
  } as unknown as NetworkRow;
}

describe('request name', () => {
  it('shows the last path segment with its query, decoded', () => {
    expect(requestName('https://api.test/v2/outlets')).toBe('outlets');
    expect(requestName('https://api.test/a/financials?startDate=2026-12-06&x=a%20b')).toBe(
      'financials?startDate=2026-12-06&x=a b',
    );
    expect(requestName('http://10.0.2.2:8081/assets/img/logo.png?platform=android')).toBe(
      'logo.png?platform=android',
    );
  });

  it('falls back to the host, the query alone and the whole text', () => {
    expect(requestName('http://localhost:8081/')).toBe('localhost:8081');
    expect(requestName('https://api.test')).toBe('api.test');
    expect(requestName('https://api.test/dir/')).toBe('dir');
    expect(requestName('https://api.test/?a=1')).toBe('api.test?a=1');
    expect(requestName('not a url')).toBe('not a url');
    expect(requestName('')).toBe('');
  });

  it('keeps a malformed escape as written and cuts a data URL', () => {
    expect(requestName('https://api.test/100%')).toBe('100%');
    expect(requestName('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA')).toBe(
      'data:image/png;base6...',
    );
    expect(requestName('data:text/plain,hi')).toBe('data:text/plain,hi');
  });
});

describe('status label', () => {
  it('writes a response as its number and the rest as a state', () => {
    const labels = [
      row({ end: { outcome: 'response', status: 204 } }),
      row({ end: { outcome: 'error' } }),
      row({ end: { outcome: 'timeout' } }),
      row({ end: { outcome: 'abort' } }),
      row({ end: { outcome: 'interrupted' } }),
      row({ end: { outcome: 'response' } }),
      row(),
      row({ status: 'Disconnected' }),
    ].map(statusLabel);
    expect(labels).toEqual([
      '204',
      '(failed)',
      '(timed out)',
      '(canceled)',
      '(interrupted)',
      '(unknown)',
      '(pending)',
      '(disconnected)',
    ]);
  });

  it('says when the start of the request is no longer kept', () => {
    expect(statusLabel(row({ started: false, end: { outcome: 'response', status: 200 } }))).toBe(
      '200 (partial)',
    );
  });
});

describe('request type', () => {
  it('names a JavaScript request after the API it called', () => {
    const image = { image: { format: 'png' } };
    expect(requestType(row({ transport: 'fetch', end: { outcome: 'response', ...image } }))).toBe(
      'fetch',
    );
    expect(requestType(row({ transport: 'xhr' }))).toBe('xhr');
  });

  it('names a native request after the image format or the MIME subtype', () => {
    const native = (end: Record<string, unknown>, load = false) =>
      requestType(row({ transport: 'android-okhttp', end: { outcome: 'response', ...end }, load }));
    expect(native({ image: { format: 'webp' } })).toBe('webp');
    expect(native({ image: { format: 'unknown', mime: 'image/svg+xml' } })).toBe('svg');
    expect(native({ response: { headers: { 'Content-Type': 'application/json; x=1' } } })).toBe(
      'json',
    );
    expect(native({ image: { format: 'unknown' } })).toBe('image');
    expect(native({}, true)).toBe('image');
    expect(native({})).toBe('other');
    expect(requestType(row({ transport: 'android-okhttp' }))).toBe('-');
  });
});

describe('size and time cells', () => {
  it('formats durations like Chrome', () => {
    expect(
      [0, 0.4, 706.2, 999.4, 999.6, 1040, 20_046, 59_999, 60_000, 90_000].map(formatDuration),
    ).toEqual([
      '0 ms',
      '0 ms',
      '706 ms',
      '999 ms',
      '1.00 s',
      '1.04 s',
      '20.05 s',
      '60.00 s',
      '1.0 min',
      '1.5 min',
    ]);
  });

  it('shows pending, unknown and cached values in their own words', () => {
    expect(sizeCell(row()).text).toBe('');
    expect(timeCell(row()).text).toBe('Pending');
    expect(timeCell(row({ status: 'Disconnected' })).text).toBe('-');
    const none = row({ end: { outcome: 'response', status: 200 } });
    expect([sizeCell(none).text, timeCell(none).text]).toEqual(['-', '-']);
    const cached = row({ end: { outcome: 'response', status: 200, httpCache: 'cache', bytes: 5 } });
    expect(sizeCell(cached).text).toBe('(disk cache)');
  });

  it('shows the body size and the duration when known', () => {
    const done = row({ end: { outcome: 'response', status: 200, bytes: 3400, durationMs: 36.4 } });
    expect([sizeCell(done).text, timeCell(done).text]).toEqual(['3.4 kB', '36 ms']);
    const text = row({
      end: { outcome: 'response', status: 200, response: { body: { size: 0 } } },
    });
    expect(sizeCell(text).text).toBe('0 B');
  });
});

describe('a table row', () => {
  const full = (shape: RowShape & { method?: string; url?: string }) => {
    const base = row(shape) as unknown as { start?: Record<string, unknown> };
    if (base.start)
      Object.assign(base.start, {
        method: shape.method ?? 'GET',
        url: shape.url ?? 'https://api.test/v2/outlets?page=1',
      });
    return base as unknown as NetworkRow;
  };

  it('collects the cells of a response, a failure and a pending request', () => {
    const ok = networkCells(
      full({ end: { outcome: 'response', status: 200, bytes: 3400, durationMs: 36.4 } }),
    );
    expect([ok.name, ok.method, ok.status.text, ok.type, ok.size.text, ok.time.text]).toEqual([
      'outlets?page=1',
      'GET',
      '200',
      'xhr',
      '3.4 kB',
      '36 ms',
    ]);
    expect(ok.url).toBe('https://api.test/v2/outlets?page=1');
    const bad = networkCells(
      full({
        method: 'POST',
        url: 'https://auth.test/auth/v2/login',
        end: { outcome: 'error', durationMs: 20_046 },
      }),
    );
    expect([bad.name, bad.method, bad.status.text, bad.size.text, bad.time.text]).toEqual([
      'login',
      'POST',
      '(failed)',
      '-',
      '20.05 s',
    ]);
    expect(bad.status.title).toBe('The request failed before a response arrived.');
    const pending = networkCells(full({ transport: 'fetch' }));
    expect([pending.status.text, pending.type, pending.size.text, pending.time.text]).toEqual([
      '(pending)',
      'fetch',
      '',
      'Pending',
    ]);
  });

  it('marks a request that failed or got an error status, and nothing else', () => {
    const failed = (end?: Record<string, unknown>) => networkCells(full(end ? { end } : {})).failed;
    expect(failed({ outcome: 'error' })).toBe(true);
    expect(failed({ outcome: 'response', status: 404 })).toBe(true);
    expect(failed({ outcome: 'response', status: 304 })).toBe(false);
    expect(failed()).toBe(false);
  });
});
