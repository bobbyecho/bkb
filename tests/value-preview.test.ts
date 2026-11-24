import { expect, it } from 'vitest';
import {
  previewValue,
  serializedPreview,
  snapshotValue,
  withheldPreview,
} from '../packages/sdk/src/value-preview';

it('shows an ordinary value as bounded JavaScript text', () => {
  expect(previewValue('count', 3)).toEqual({
    status: 'available',
    format: 'javascript-preview',
    text: '3',
  });
  expect(previewValue('items', ['a', { id: 1 }])).toMatchObject({
    status: 'available',
    text: '["a",{"id":1}]',
  });
});

it('withholds a value whose key looks like a credential, without reading it', () => {
  const trap = {
    get secret(): string {
      throw new Error('must not be read');
    },
  };
  expect(previewValue('accessToken', trap)).toEqual({ status: 'redacted' });
  expect(withheldPreview('password', 'hunter2')).toEqual({ status: 'redacted' });
});

it('omits scalars that cannot be compared and cuts very long strings', () => {
  expect(withheldPreview('id', Symbol('x'))).toMatchObject({ status: 'omitted' });
  expect(withheldPreview('id', 10n)).toMatchObject({ status: 'omitted' });
  const long = withheldPreview('note', 'x'.repeat(300));
  expect(long).toMatchObject({ status: 'truncated', format: 'javascript-preview' });
  expect(long?.status === 'truncated' && long.text.length).toBeLessThanOrEqual(256);
  expect(withheldPreview('note', 'short')).toBeUndefined();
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

it('redacts credential-like fields nested inside a value', () => {
  const preview = serializedPreview({ user: 'ada', apiKey: 'abc' });
  expect(preview.status === 'available' && preview.text).toContain('[redacted]');
  expect(preview.status === 'available' && preview.text).not.toContain('abc');
});

it('snapshots a value for browsing: whole when small, redacted, flagged when cut', () => {
  expect(snapshotValue({ a: 1, list: [1, 2] })).toEqual({
    data: { a: 1, list: [1, 2] },
    truncated: false,
  });
  const redacted = snapshotValue({ user: 'ada', password: 'hunter2' });
  expect(JSON.stringify(redacted.data)).not.toContain('hunter2');
  const wide = snapshotValue(
    Array.from({ length: 500 }, (_, index) => ({ id: index, text: 'x'.repeat(40) })),
  );
  expect(wide.truncated).toBe(true);
  expect(JSON.stringify(wide.data).length).toBeLessThanOrEqual(14000);
});
