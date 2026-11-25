import { describe, expect, it } from 'vitest';
import { bodyJson, requestAsCurl, requestAsJson } from '../apps/desktop/src/renderer/network-copy';
import type { NetworkRow } from '../packages/protocol/src';

const row = {
  id: 'r',
  status: '200',
  start: {
    phase: 'start',
    method: 'POST',
    url: "https://api.example.com/orders?q=it's",
    request: {
      headers: { 'content-type': 'application/json', 'content-length': '12' },
      body: { state: 'captured', reason: 'Bounded JSON', value: { id: 1 } },
    },
  },
  end: {
    phase: 'end',
    outcome: 'response',
    status: 200,
    durationMs: 12.5,
    response: { headers: {}, body: { state: 'captured', reason: 'Text', value: 'ok' } },
  },
} as unknown as NetworkRow;

describe('network copy', () => {
  it('offers JSON only for JSON bodies', () => {
    expect(bodyJson({ state: 'captured', reason: '', value: { a: 1 } })).toBe('{\n  "a": 1\n}');
    expect(bodyJson({ state: 'captured', reason: '', value: '[1,2]' })).toBe('[\n  1,\n  2\n]');
    expect(bodyJson({ state: 'captured', reason: '', value: 'plain text' })).toBeUndefined();
    expect(bodyJson({ state: 'captured', reason: '', value: '42' })).toBeUndefined();
    expect(bodyJson({ state: 'omitted', reason: 'Stream body is not read' })).toBeUndefined();
  });

  it('builds a curl command with quoted values and without content-length', () => {
    expect(requestAsCurl(row)).toBe(
      [
        'curl',
        '-X POST',
        `'https://api.example.com/orders?q=it'\\''s'`,
        `-H 'content-type: application/json'`,
        `--data-raw '{"id":1}'`,
      ].join(' \\\n  '),
    );
  });

  it('copies the exchange as JSON', () => {
    expect(JSON.parse(requestAsJson(row))).toMatchObject({
      method: 'POST',
      status: 200,
      durationMs: 12.5,
      request: { body: { id: 1 } },
      response: { body: 'ok' },
    });
  });
});
