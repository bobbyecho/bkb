import { expect, it } from 'vitest';
import { diffState, MAX_CHANGES_PER_UPDATE } from '../packages/plugins/zustand/src/diff';

const text = (preview: unknown): string | undefined =>
  preview !== null && typeof preview === 'object' && 'text' in preview
    ? String(preview.text)
    : undefined;

it('reports a changed scalar with both sides', () => {
  const { changes } = diffState({ total: 12 }, { total: 15 });
  expect(changes).toHaveLength(1);
  expect(changes[0]).toMatchObject({ path: 'total', kind: 'changed' });
  expect(text(changes[0]?.before)).toBe('12');
  expect(text(changes[0]?.after)).toBe('15');
});

it('reports nothing for an equal or untouched state', () => {
  const shared = { id: 1 };
  expect(diffState({ a: 1, shared }, { a: 1, shared }).changes).toEqual([]);
  expect(diffState({ a: { b: 1 } }, { a: { b: 1 } }).changes).toEqual([]);
});

it('names added and removed paths, with the missing side null', () => {
  const { changes } = diffState({ gone: 1, kept: 1 }, { added: 2, kept: 1 });
  const byPath = Object.fromEntries(changes.map((change) => [change.path, change]));
  expect(byPath.added).toMatchObject({ kind: 'added', before: null });
  expect(byPath.gone).toMatchObject({ kind: 'removed', after: null });
  expect(byPath.kept).toBeUndefined();
});

it('shows array growth as an added index, not a whole new array', () => {
  const { changes } = diffState({ items: ['a', 'b'] }, { items: ['a', 'b', 'c'] });
  expect(changes.map((change) => [change.path, change.kind])).toEqual([['items[2]', 'added']]);
});

it('descends into nested objects and writes paths the way the code reads', () => {
  const { changes } = diffState(
    { user: { profile: { name: 'a' } }, 'odd key': 1 },
    { user: { profile: { name: 'b' } }, 'odd key': 2 },
  );
  expect(changes.map((change) => change.path).sort()).toEqual(['["odd key"]', 'user.profile.name']);
});

it('stops opening objects at three levels and compares deeper values by identity', () => {
  const { changes } = diffState({ a: { b: { c: { d: 1 } } } }, { a: { b: { c: { d: 2 } } } });
  expect(changes).toHaveLength(1);
  expect(changes[0]?.path).toBe('a.b.c');
  expect(changes[0]?.kind).toBe('changed');
});

it('ignores functions, which are the store actions', () => {
  const { changes } = diffState({ n: 1, act: () => 1 }, { n: 1, act: () => 2 });
  expect(changes).toEqual([]);
});

it('diffs credential-like keys like any other key and shows their values', () => {
  const { changes } = diffState(
    { token: { value: 'one' }, secret: 'x' },
    { token: { value: 'two' }, secret: 'y' },
  );
  expect(changes.map((change) => change.path).sort()).toEqual(['secret', 'token.value']);
  const secret = changes.find((change) => change.path === 'secret');
  expect(secret?.before).toMatchObject({ status: 'available', text: '"x"' });
  expect(secret?.after).toMatchObject({ status: 'available', text: '"y"' });
});

it('caps the changes of one update and counts the rest', () => {
  const before: Record<string, number> = {};
  const after: Record<string, number> = {};
  for (let index = 0; index < MAX_CHANGES_PER_UPDATE + 5; index++) {
    before['k' + index] = 0;
    after['k' + index] = 1;
  }
  const result = diffState(before, after);
  expect(result.changes).toHaveLength(MAX_CHANGES_PER_UPDATE);
  expect(result.omittedChanges).toBe(5);
});

it('does not read getters', () => {
  const trap = {
    get danger(): number {
      throw new Error('a getter must not run');
    },
    ok: 1,
  };
  expect(diffState(trap, { ok: 2 }).changes.map((change) => change.path)).toEqual(['ok']);
});

it('handles cyclic state without looping', () => {
  const a: Record<string, unknown> = { name: 'a' };
  a.self = a;
  const b: Record<string, unknown> = { name: 'b' };
  b.self = b;
  expect(diffState(a, b).changes.length).toBeGreaterThan(0);
});
