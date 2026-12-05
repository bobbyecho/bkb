import { afterEach, describe, expect, it, vi } from 'vitest';
import { installAndroidNetworkCapture, javascriptCoverage } from '../packages/sdk/src/network';
import type { AndroidNetworkBridge, NetworkCoverage } from '../packages/sdk/src/network';
import { mergeCoverage, withNativeReport } from '../packages/sdk/src/network/native-coverage';
import { networkCoverageSchema } from '../packages/protocol/src';

const captures: Array<{ dispose: () => void }> = [];
afterEach(() => {
  captures.splice(0).forEach((capture) => capture.dispose());
  vi.useRealTimers();
});

const REPORT = {
  libraries: [
    { id: 'fresco', version: '2.5.0', detected: true, state: 'hooked', reason: 'Listener added' },
    { id: 'glide', version: '5.0.5', detected: true, state: 'degraded', reason: 'No listener API' },
    {
      id: 'coil',
      version: '2.0.0',
      detected: true,
      state: 'not-hooked',
      reason: 'Apply the plugin',
    },
    { id: 'picasso', version: '2.8', detected: true, state: 'hooked', reason: 'OkHttp level only' },
  ],
  okhttpHooked: true,
  okhttp: '4.9.3',
  dropped: 0,
};

function install(bridge: Partial<AndroidNetworkBridge>, updates: NetworkCoverage[] = []) {
  const capture = installAndroidNetworkCapture({
    enabled: true,
    bridge: { version: 1, start: vi.fn(), stop: vi.fn(), ...bridge },
    subscribe: () => () => undefined,
    onEvent: () => undefined,
    onCoverage: (coverage) => updates.push(JSON.parse(JSON.stringify(coverage)) as NetworkCoverage),
  });
  captures.push(capture);
  return capture;
}

describe('native image library coverage', () => {
  it('turns the native report into one entry per library with a status and a fix', () => {
    const apis = withNativeReport(
      [{ api: 'Android configured OkHttp clients', status: 'available', reason: 'x' }],
      REPORT,
    );
    expect(apis.map((entry) => [entry.api, entry.status])).toEqual([
      ['Android configured OkHttp clients', 'available'],
      ['Fresco 2.5.0', 'available'],
      ['Glide 5.0.5', 'unverified'],
      ['Coil 2.0.0', 'unavailable'],
      ['Picasso 2.8', 'available'],
    ]);
    expect(apis[3]?.reason).toBe('Apply the plugin');
    expect(apis[0]?.reason).toContain('every other OkHttp client');
    expect(apis[0]?.reason).toContain('OkHttp 4.9.3');
  });

  it('does not claim the build-time hook when it did not run, and shows dropped events', () => {
    const base = [
      { api: 'Android configured OkHttp clients', status: 'available' as const, reason: 'x' },
    ];
    const apis = withNativeReport(base, { ...REPORT, okhttpHooked: false, dropped: 7 });
    expect(apis[0]?.reason).toBe('x');
    const dropped = apis.find((entry) => entry.api === 'Native event queue');
    expect(dropped?.reason).toContain('7 native events');
    expect(dropped?.status).toBe('unverified');
  });

  it('ignores invalid reports and unknown libraries and bounds the text', () => {
    const base = [
      { api: 'Android configured OkHttp clients', status: 'available' as const, reason: 'x' },
    ];
    expect(withNativeReport(base, undefined)).toEqual(base);
    expect(withNativeReport(base, { libraries: 'nope' })).toEqual(base);
    const hostile = {
      libraries: [
        { id: 'constructor', state: 'hooked' },
        { id: 'toString', state: 'hooked' },
        { id: 'glide', version: 'v'.repeat(500), state: 'hooked', reason: 'r'.repeat(5000) },
        null,
        { id: 'fresco', state: 7 },
      ],
      dropped: Number.NaN,
    };
    const apis = withNativeReport(base, hostile);
    expect(apis).toHaveLength(3);
    expect(apis[1]?.api.length).toBeLessThanOrEqual(64);
    expect(apis[1]?.reason.length).toBeLessThanOrEqual(300);
    expect(apis[2]).toMatchObject({ api: 'Fresco', status: 'unverified' });
  });

  it('merges with the JavaScript coverage without duplicates and within 16 entries', () => {
    const javascript = javascriptCoverage({ coverage: { fetch: true, xhr: true } });
    const capture = install({ getCoverage: () => Promise.resolve(REPORT) });
    const merged = mergeCoverage(javascript, withNativeReport(capture.coverage.apis, REPORT));
    const names = merged.apis.map((entry) => entry.api);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining(['global fetch', 'Fresco 2.5.0', 'Picasso 2.8']));
    expect(merged.apis.length).toBeLessThanOrEqual(16);
    expect(networkCoverageSchema.safeParse(merged).success).toBe(true);
    const crowded = mergeCoverage(
      javascript,
      Array.from({ length: 30 }, (_, index) => ({
        api: `Extra ${index}`,
        status: 'unverified' as const,
        reason: 'x',
      })),
    );
    expect(crowded.apis).toHaveLength(16);
  });
});

describe('reading the report from the bridge', () => {
  it('reports once the bridge answers and only again when the report changes', async () => {
    vi.useFakeTimers();
    const updates: NetworkCoverage[] = [];
    const getCoverage = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce({
        libraries: [{ id: 'glide', state: 'not-hooked', reason: 'Not yet' }],
      })
      .mockResolvedValueOnce({
        libraries: [{ id: 'glide', state: 'not-hooked', reason: 'Not yet' }],
      })
      .mockResolvedValueOnce({ libraries: [{ id: 'glide', state: 'hooked', reason: 'Hooked' }] });
    const capture = install({ getCoverage }, updates);
    await vi.advanceTimersByTimeAsync(0);
    expect(updates).toHaveLength(1);
    expect(updates[0]?.apis.at(-1)).toMatchObject({ api: 'Glide', status: 'unavailable' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(getCoverage).toHaveBeenCalledTimes(2);
    expect(updates).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(15000);
    expect(updates).toHaveLength(2);
    expect(updates[1]?.apis.at(-1)).toMatchObject({ api: 'Glide', status: 'available' });
    expect(capture.coverage.apis.at(-1)).toMatchObject({ status: 'available' });
  });

  it('stays quiet when the native copy has no getCoverage or the call fails', async () => {
    vi.useFakeTimers();
    const updates: NetworkCoverage[] = [];
    const old = install({}, updates);
    const before = JSON.stringify(old.coverage);
    await vi.advanceTimersByTimeAsync(30000);
    expect(updates).toEqual([]);
    expect(JSON.stringify(old.coverage)).toBe(before);
    old.dispose();
    const rejecting = install({ getCoverage: () => Promise.reject(new Error('boom')) }, updates);
    const throwing = install(
      {
        getCoverage: () => {
          throw new Error('sync');
        },
      },
      updates,
    );
    await vi.advanceTimersByTimeAsync(30000);
    expect(updates).toEqual([]);
    expect(rejecting.status).toBe('installed');
    expect(throwing.status).toBe('installed');
  });

  it('stops asking and reporting after dispose', async () => {
    vi.useFakeTimers();
    const updates: NetworkCoverage[] = [];
    const getCoverage = vi.fn<() => Promise<unknown>>().mockResolvedValue(REPORT);
    const capture = install({ getCoverage }, updates);
    capture.dispose();
    await vi.advanceTimersByTimeAsync(30000);
    expect(getCoverage).toHaveBeenCalledTimes(1);
    expect(updates).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
