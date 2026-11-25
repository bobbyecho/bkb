import { describe, expect, it } from 'vitest';
import type { LogEvent } from '../packages/protocol/src';
import {
  groupLogItems,
  matchesLogQuery,
  parseAnsi,
  parseLogQuery,
  payloadPreview,
} from '../apps/desktop/src/renderer/log-stream';

function event(index: number, change: Partial<LogEvent> = {}): LogEvent {
  return {
    eventId: 'event-' + index,
    sequence: index,
    timestamp: 1_000 + index * 100,
    channel: 'custom',
    name: 'Loaded orders',
    kind: 'log',
    level: 'info',
    payload: { count: 3 },
    tags: {},
    projectId: 'project',
    workspaceId: 'workspace',
    targetId: 'target',
    runtimeInstanceId: 'runtime',
    source: 'sdk',
    ...change,
  };
}

describe('log query', () => {
  it('separates field tokens from free text', () => {
    expect(parseLogQuery('level:error source:metro Failed Fetch')).toEqual({
      level: 'error',
      source: 'metro',
      text: 'failed fetch',
    });
  });

  it('matches tokens and text together', () => {
    const query = parseLogQuery('level:warn orders');
    expect(matchesLogQuery(event(1, { level: 'warn' }), query)).toBe(true);
    expect(matchesLogQuery(event(1), query)).toBe(false);
    expect(
      matchesLogQuery(event(1, { level: 'warn', name: 'Other', payload: { orders: 1 } }), query),
    ).toBe(true);
    expect(matchesLogQuery(event(1, { level: 'warn', name: 'x', payload: {} }), query)).toBe(false);
  });

  it('matches file tokens against message and payload text', () => {
    const query = parseLogQuery('file:OrdersScreen');
    expect(matchesLogQuery(event(1, { payload: { at: 'OrdersScreen.tsx:4' } }), query)).toBe(true);
    expect(matchesLogQuery(event(1), query)).toBe(false);
  });
});

describe('log grouping', () => {
  it('collapses consecutive identical events and keeps the newest', () => {
    const items = groupLogItems([event(1), event(2), event(3, { name: 'Other' }), event(4)]);
    expect(items.map((item) => [item.event.eventId, item.count])).toEqual([
      ['event-2', 2],
      ['event-3', 1],
      ['event-4', 1],
    ]);
  });

  it('does not mark time gaps between events', () => {
    const items = groupLogItems([event(1), event(2, { timestamp: 20_000, name: 'Later' })]);
    expect(items.map((item) => Object.keys(item).sort())).toEqual([
      ['count', 'event'],
      ['count', 'event'],
    ]);
  });
});

describe('row previews', () => {
  it('summarises objects on one line and clips long values', () => {
    expect(payloadPreview({ rows: 12, list: [1, 2], nested: { a: 1 }, name: 'x' })).toBe(
      '{ rows: 12, list: Array(2), nested: {…}, name: "x" }',
    );
    expect(payloadPreview('a'.repeat(200), 10)).toBe('aaaaaaaaa…');
    expect(payloadPreview({})).toBe('');
    expect(payloadPreview('[undefined]')).toBe('');
  });

  it('turns ANSI colour codes into tone segments', () => {
    const escape = String.fromCharCode(27);
    expect(parseAnsi(`${escape}[1;31mError${escape}[0m done`)).toEqual([
      { text: 'Error', tone: 'danger', bold: true },
      { text: ' done' },
    ]);
  });
});
