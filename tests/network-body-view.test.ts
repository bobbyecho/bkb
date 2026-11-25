import { describe, expect, it } from 'vitest';
import {
  bodyDisplayText,
  formatBytes,
  isJsonBody,
  prettyJson,
  queryParameters,
  readFullBody,
  splitUrl,
} from '../apps/desktop/src/renderer/network-body';
import type { NetworkBodyRequest } from '../packages/protocol/src';

describe('network detail helpers', () => {
  it('splits the address from the query and decodes the parameters in order', () => {
    const url =
      'https://localhost:9090/v1/outlets/15?startDate=2026-11-25T00%3A00&q=a+b&q=c&flag#top';
    expect(splitUrl(url)).toEqual({
      address: 'localhost:9090/v1/outlets/15',
      query: '?startDate=2026-11-25T00%3A00&q=a+b&q=c&flag#top',
    });
    expect(queryParameters(url)).toEqual([
      { key: 'startDate', value: '2026-11-25T00:00' },
      { key: 'q', value: 'a b' },
      { key: 'q', value: 'c' },
      { key: 'flag', value: '' },
    ]);
    expect(queryParameters('http://host/path')).toEqual([]);
    expect(queryParameters('http://host/?bad=%E0%A4%A')).toEqual([
      { key: 'bad', value: '%E0%A4%A' },
    ]);
  });

  it('pretty prints complete JSON and leaves other text as received', () => {
    expect(prettyJson('{"a":[1]}')).toBe('{\n  "a": [\n    1\n  ]\n}');
    expect(prettyJson('42')).toBeUndefined();
    expect(prettyJson('{"a":')).toBeUndefined();
    const complete = { state: 'captured' as const, reason: 'Text', value: '{"a":1}' };
    expect(bodyDisplayText(complete)).toBe('{\n  "a": 1\n}');
    const cut = { ...complete, value: '{"a":1,"b":', truncated: true };
    expect(bodyDisplayText(cut)).toBe('{"a":1,"b":');
  });

  it('offers JSON for JSON content types, JSON text and the start of a cut JSON body', () => {
    const body = (value: string, truncated = false) => ({
      state: 'captured' as const,
      reason: '',
      value,
      truncated,
    });
    expect(isJsonBody(body('not json'), 'application/json; charset=utf-8')).toBe(true);
    expect(isJsonBody(body('[1,2]'), '')).toBe(true);
    expect(isJsonBody(body('{"cut":', true), '')).toBe(true);
    expect(isJsonBody(body('plain text'), 'text/plain')).toBe(false);
    expect(isJsonBody({ state: 'omitted', reason: 'No body' }, 'application/json')).toBe(false);
  });

  it('formats sizes in B, KB and MB', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(32 * 1024)).toBe('32 KB');
    expect(formatBytes(2.1 * 1024 * 1024)).toBe('2.1 MB');
  });

  it('reads a full body part by part', async () => {
    const text = 'x'.repeat(10) + 'y'.repeat(5);
    const offsets: number[] = [];
    const read = (request: NetworkBodyRequest) => {
      offsets.push(request.offset);
      const part = text.slice(request.offset, request.offset + 4);
      return Promise.resolve({
        text: part,
        length: text.length,
        done: request.offset + part.length >= text.length,
      });
    };
    expect(await readFullBody(read, { workspaceId: 'w', targetId: 't', bodyId: 'b' })).toBe(text);
    expect(offsets).toEqual([0, 4, 8, 12]);
  });
});
