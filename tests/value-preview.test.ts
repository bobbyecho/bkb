import { expect, it } from 'vitest';
import {
  previewValue,
  serializedPreview,
  snapshotValue,
  scalarPreview,
} from '../packages/sdk/src/value-preview';

it('shows an ordinary value as bounded JavaScript text', () => {
  expect(previewValue(3)).toEqual({
    status: 'available',
    format: 'javascript-preview',
    text: '3',
  });
  expect(previewValue(['a', { id: 1 }])).toMatchObject({
    status: 'available',
    text: '["a",{"id":1}]',
  });
});

it('shows credential-like values as they are (development data)', () => {
  expect(previewValue({ accessToken: 'abc', password: 'hunter2' })).toMatchObject({
    status: 'available',
    text: '{"accessToken":"abc","password":"hunter2"}',
  });
});

it('omits scalars that cannot be compared and cuts very long strings', () => {
  expect(scalarPreview(Symbol('x'))).toMatchObject({ status: 'omitted' });
  expect(scalarPreview(10n)).toMatchObject({ status: 'omitted' });
  const long = scalarPreview('x'.repeat(300));
  expect(long).toMatchObject({ status: 'truncated', format: 'javascript-preview' });
  expect(long?.status === 'truncated' && long.text.length).toBeLessThanOrEqual(256);
  expect(scalarPreview('short')).toBeUndefined();
});

it('marks a preview truncated when the serializer or the character budget cut it', () => {
  const wide = { list: Array.from({ length: 200 }, (_, index) => 'item ' + index) };
  expect(serializedPreview(wide)).toMatchObject({ status: 'truncated' });
  const deep = { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } };
  expect(serializedPreview(deep)).toMatchObject({ status: 'truncated' });
  const loop: Record<string, unknown> = { name: 'loop' };
  loop.self = loop;
  const looped = serializedPreview(loop);
  expect(looped.status === 'available' && looped.text).toContain('[circular]');
});

it('shows credential-like fields nested inside a value', () => {
  const preview = serializedPreview({ user: 'ada', apiKey: 'abc' });
  expect(preview.status === 'available' && preview.text).toContain('"apiKey":"abc"');
});

it('snapshots a value for browsing: whole when small, credentials shown, flagged when cut', () => {
  expect(snapshotValue({ a: 1, list: [1, 2] })).toEqual({
    data: { a: 1, list: [1, 2] },
    truncated: false,
  });
  expect(snapshotValue({ user: 'ada', password: 'hunter2' }).data).toEqual({
    user: 'ada',
    password: 'hunter2',
  });
  const wide = snapshotValue(
    Array.from({ length: 500 }, (_, index) => ({ id: index, text: 'x'.repeat(40) })),
  );
  expect(wide.truncated).toBe(true);
  expect(JSON.stringify(wide.data).length).toBeLessThanOrEqual(14000);
});
