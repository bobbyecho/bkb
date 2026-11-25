import { expect, it } from 'vitest';
import { RenderValues } from '../packages/sdk/src/renders/values';
import { snapshot, changes } from '../packages/sdk/src/renders/snapshot';
import { fiber } from './renders-harness';
const backend = { name: 'react18-flags-v1', flag: 'flags' as const, contextValues: true };
it('captures immutable previews and reference-only changes without invoking getters', () => {
  let reads = 0;
  const props = { data: { name: 'before' }, password: 'must-not-retain' };
  Object.defineProperty(props, 'getter', {
    enumerable: true,
    get() {
      reads++;
      throw new Error('Getter');
    },
  });
  const values = new RenderValues(),
    before = snapshot(fiber('Leaf', props), backend, values);
  const after = snapshot(
    fiber('Leaf', { ...{ data: { name: 'before' } }, password: 'other' }),
    backend,
    values,
  );
  const diff = changes(before, after);
  expect(diff.find((change) => change.field === 'data')).toMatchObject({
    comparison: 'reference-only',
  });
  expect(before.fields.get('props:password')?.value.preview).toMatchObject({
    status: 'available',
    text: '"must-not-retain"',
  });
  expect(before.fields.get('props:password')?.value.identity).toBe('must-not-retain');
  props.data.name = 'mutated';
  expect(before.fields.get('props:data')?.value.preview).toMatchObject({
    text: '{"name":"before"}',
  });
  expect(reads).toBe(0);
});
it('compares hooks/context values and bounds retained long scalar values', () => {
  const values = new RenderValues();
  const first = fiber(
    'Leaf',
    {},
    { memoizedState: 0, queue: { dispatch: () => undefined }, next: null },
  );
  first.dependencies = { firstContext: { memoizedValue: 'before', next: null } };
  const before = snapshot(first, backend, values);
  const next = {
    ...first,
    memoizedState: { memoizedState: 1, queue: { dispatch: () => undefined }, next: null },
    dependencies: { firstContext: { memoizedValue: 'after', next: null } },
  };
  expect(changes(before, snapshot(next, backend, values)).map((change) => change.category)).toEqual(
    ['hooks', 'context'],
  );
  const long = 'a'.repeat(100000),
    saved = values.save({ long }, 'long');
  expect(saved.identity).not.toBe(long);
  expect(saved.preview).toMatchObject({ status: 'truncated' });
});
it('marks omitted fields as partial evidence rather than inferring a parent cause', () => {
  const props = Object.fromEntries(
    Array.from({ length: 21 }, (_, index) => ['field' + index, index]),
  );
  const result = snapshot(fiber('Leaf', props), backend, new RenderValues());
  expect(result.fields.size).toBe(20);
  expect(result.partial).toBe(true);
});
