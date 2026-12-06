import { describe, expect, it } from 'vitest';
import { methodTone, outcomeTooltip, statusTone } from '../apps/desktop/src/renderer/network-tone';
import { coverageNotes } from '../apps/desktop/src/renderer/NetworkCoverage';
import type { NetworkRow } from '../packages/protocol/src';

function row(
  end?: { outcome: string; status?: number; error?: string },
  started = true,
): NetworkRow {
  return {
    ...(started ? { start: { phase: 'start' } } : {}),
    ...(end ? { end: { phase: 'end', ...end } } : {}),
  } as unknown as NetworkRow;
}

describe('network tones', () => {
  it('colours methods the way API tools do', () => {
    expect(['GET', 'post', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].map(methodTone)).toEqual([
      'success',
      'warning',
      'info',
      'info',
      'danger',
      'neutral',
    ]);
  });

  it('colours a response by its status class and a failed request as an error', () => {
    const tones = [204, 302, 404, 503].map((status) =>
      statusTone(row({ outcome: 'response', status })),
    );
    expect(tones).toEqual(['success', 'info', 'warning', 'danger']);
    expect(statusTone(row({ outcome: 'error' }))).toBe('danger');
    expect(statusTone(row({ outcome: 'timeout' }))).toBe('danger');
  });

  it('leaves pending and partial rows uncoloured', () => {
    expect(statusTone(row())).toBe('neutral');
    expect(statusTone(row({ outcome: 'response', status: 200 }, false))).toBe('neutral');
  });
});

describe('failure reason', () => {
  it('adds the platform message under the sentence, and says nothing for a response', () => {
    const reason = 'Unable to resolve host "api.example.com": No address associated with hostname';
    expect(outcomeTooltip(row({ outcome: 'error', error: reason }))).toBe(
      'The request failed before a response arrived.\n' + reason,
    );
    expect(outcomeTooltip(row({ outcome: 'timeout' }))).toBe('The request timed out.');
    expect(outcomeTooltip(row({ outcome: 'response', status: 200 }))).toBeUndefined();
  });
});

describe('coverage notes', () => {
  it('lists library lines, unmatched loads and hidden Metro requests, or nothing', () => {
    const coverage = {
      mode: 'android-okhttp' as const,
      apis: [{ api: 'Fresco 3.6.0', status: 'available' as const, reason: 'Hooked.' }],
    };
    const notes = coverageNotes({
      coverage,
      unmatchedLoads: 1,
      devServerRequests: 2,
      bundleOrigin: 'http://10.0.2.2:8081',
    });
    expect(notes[0]).toBe('Fresco 3.6.0: Hooked.');
    expect(notes[1]).toMatch(/^1 image load reported by an image library matched no request/);
    expect(notes[2]).toMatch(/^2 requests to Metro \(http:\/\/10\.0\.2\.2:8081\) are not listed/);
    expect(
      coverageNotes({
        coverage: undefined,
        unmatchedLoads: 0,
        devServerRequests: 0,
        bundleOrigin: undefined,
      }),
    ).toEqual([]);
  });
});
