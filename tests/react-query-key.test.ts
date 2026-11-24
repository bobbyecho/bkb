import { expect, it } from 'vitest';
import { formatQueryKey } from '../packages/plugins/react-query/src/key';

it('prints a key the way it is written in code', () => {
  expect(formatQueryKey(['todos', { page: 2 }])).toBe("['todos', { page: 2 }]");
  expect(formatQueryKey(['user', 'me'])).toBe("['user', 'me']");
  expect(formatQueryKey(['orders', 881, true, null])).toBe("['orders', 881, true, null]");
  expect(formatQueryKey([])).toBe('[]');
  expect(formatQueryKey(['a', {}])).toBe("['a', {}]");
});

it('quotes object keys that are not identifiers and escapes strings', () => {
  expect(formatQueryKey([{ 'odd key': 1, ok: 2 }])).toBe("[{ 'odd key': 1, ok: 2 }]");
  expect(formatQueryKey(["it's"])).toBe("['it\\'s']");
});

it('bounds depth, width and length', () => {
  expect(formatQueryKey([[[[[1]]]]])).toBe('[[[[[…]]]]]');
  const wide = formatQueryKey(Array.from({ length: 20 }, (_, index) => index));
  expect(wide).toBe('[0, 1, 2, 3, 4, 5, 6, 7, …]');
  expect(formatQueryKey(['x'.repeat(500)]).length).toBeLessThanOrEqual(200);
});

it('survives cycles and values that cannot be printed', () => {
  const loop: Record<string, unknown> = {};
  loop.self = loop;
  expect(formatQueryKey([loop])).toBe('[{ self: [Circular] }]');
  expect(formatQueryKey([undefined, () => 1, 3n])).toBe('[undefined, [Function], 3n]');
});
