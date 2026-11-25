import { expect, it } from 'vitest';
import { changeSummary, stateStoreRows } from '../packages/protocol/src/state-store-rows';
import type { LogEvent, Target } from '../packages/protocol/src/models';
import type { StoreUpdatePayload } from '../packages/protocol/src/diagnostics/state-stores';

const target = {
  id: 'w:r',
  workspaceId: 'w',
  runtimeInstanceId: 'r',
} as Target;

const preview = (text: string) => ({
  status: 'available' as const,
  format: 'javascript-preview' as const,
  text,
});

function update(patch: Partial<StoreUpdatePayload> = {}): StoreUpdatePayload {
  return {
    storeId: 'cart',
    store: 'cart',
    action: 'addItem',
    duringAsyncAction: false,
    changes: [{ path: 'count', kind: 'changed', before: preview('0'), after: preview('1') }],
    omittedChanges: 0,
    timestamp: 1,
    source: null,
    ...patch,
  };
}

function event(id: string, payload: unknown, patch: Partial<LogEvent> = {}): LogEvent {
  return {
    eventId: id,
    sequence: 0,
    timestamp: Number(id.replace(/\D/g, '')) || 0,
    channel: 'bkb.state-stores',
    kind: 'log',
    name: 'update',
    level: 'info',
    payload,
    projectId: 'p',
    workspaceId: 'w',
    targetId: 'w:r',
    runtimeInstanceId: 'r',
    source: 'sdk',
    ...patch,
  } as LogEvent;
}

it('lists the updates of one runtime in order and skips everything else', () => {
  const rows = stateStoreRows(
    [
      event('e1', update()),
      event('e2', update({ storeId: 'session', action: 'login' })),
      event('x', update(), { runtimeInstanceId: 'old' }),
      event('y', update(), { channel: 'custom' }),
      event('z', { nope: true }),
    ],
    target,
  );
  expect(rows.map((row) => row.update.storeId)).toEqual(['cart', 'session']);
});

it('folds identical updates in a row into one counted row that keeps the latest values', () => {
  const rows = stateStoreRows(
    [
      event('e1', update()),
      event(
        'e2',
        update({
          changes: [{ path: 'count', kind: 'changed', before: preview('1'), after: preview('2') }],
        }),
      ),
      event('e3', update({ action: 'other' })),
      event('e4', update()),
    ],
    target,
  );
  expect(rows.map((row) => [row.update.action, row.count, row.id])).toEqual([
    ['addItem', 2, 'e2'],
    ['other', 1, 'e3'],
    ['addItem', 1, 'e4'],
  ]);
  expect(rows[0]?.update.changes[0]?.after).toMatchObject({ text: '2' });
});

it('says each change in one line, shows credential values and counts the rest', () => {
  expect(changeSummary(update())).toBe('count 0 → 1');
  const many = update({
    changes: [
      { path: 'items[2]', kind: 'added', before: null, after: preview('{}') },
      { path: 'gone', kind: 'removed', before: preview('1'), after: null },
      {
        path: 'token',
        kind: 'changed',
        before: preview('"old-token"'),
        after: preview('"new-token"'),
      },
      { path: 'a', kind: 'changed', before: preview('1'), after: preview('2') },
    ],
    omittedChanges: 5,
  });
  expect(changeSummary(many)).toBe(
    'items[2] added, gone removed, token "old-token" → "new-token", +6 more',
  );
});

it('shortens long values in the summary', () => {
  const long = update({
    changes: [
      {
        path: 'text',
        kind: 'changed',
        before: preview('"' + 'a'.repeat(60) + '"'),
        after: preview('"b"'),
      },
    ],
  });
  expect(changeSummary(long).length).toBeLessThan(60);
  expect(changeSummary(long)).toContain('…');
});
