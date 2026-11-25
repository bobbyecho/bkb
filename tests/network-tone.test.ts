import { describe, expect, it } from 'vitest';
import { methodTone, statusTone } from '../apps/desktop/src/renderer/network-tone';
import type { NetworkRow } from '../packages/protocol/src';

function row(end?: { outcome: string; status?: number }, started = true): NetworkRow {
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
