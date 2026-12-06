import { describe, expect, it } from 'vitest';
import { methodTone, outcomeTooltip, statusTone } from '../apps/desktop/src/renderer/network-tone';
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
