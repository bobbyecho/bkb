import { afterEach, expect, it, vi } from 'vitest';
import { decodeCallsite, encodeCallsite } from '../packages/protocol/src/callsite';
import { callsiteTag } from '../packages/sdk/src/callsite';
import { isLibraryPath } from '../apps/desktop/src/main/stack-frames';

afterEach(() => vi.unstubAllGlobals());

it('round-trips frames grouped by file and stays under the tag limit', () => {
  const frames = [
    { file: 'http://x/index.bundle?a=1', line: 10, column: 2 },
    { file: 'http://x/index.bundle?a=1', line: 11, column: 3 },
    { file: 'http://x/other.bundle', line: 5, column: 1 },
  ];
  const text = encodeCallsite(frames);
  expect(text).toBe('http://x/index.bundle?a=1>10:2,11:3;http://x/other.bundle>5:1');
  expect(decodeCallsite(text)).toEqual(frames);
  const many = Array.from({ length: 200 }, (_, index) => ({
    file: 'http://x/' + 'a'.repeat(40) + index,
    line: index + 1,
    column: 1,
  }));
  expect((encodeCallsite(many) ?? '').length).toBeLessThanOrEqual(500);
  expect(decodeCallsite('garbage;>1:1;f>x:y')).toEqual([]);
});

it('reads V8 and JavaScriptCore stack lines into a tag', () => {
  const stack = [
    'Error',
    '    at write (http://h/index.bundle?p=1:100:5)',
    '    at fn@http://h/index.bundle?p=1:200:7',
    '    at http://h/index.bundle?p=1:300:9',
    '    at native (native)',
  ].join('\n');
  vi.stubGlobal('Error', function FakeError() {
    return { stack };
  });
  expect(decodeCallsite(callsiteTag()['bkb.stack'])).toEqual([
    { file: 'http://h/index.bundle?p=1', line: 100, column: 5 },
    { file: 'http://h/index.bundle?p=1', line: 200, column: 7 },
    { file: 'http://h/index.bundle?p=1', line: 300, column: 9 },
  ]);
});

it('treats dependency paths as library code', () => {
  expect(isLibraryPath('/app/node_modules/@bkbdev/core/dist/index.js')).toBe(true);
  expect(isLibraryPath('/repo/packages/@bkbdev/core/dist/index.js')).toBe(true);
  expect(isLibraryPath('/app/src/App.js')).toBe(false);
});
