import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ENTRY_NOT_FOUND_HINT, watchEntryNotFound } from '../packages/agent/src/metro-entry-hint';

const STACK = [
  'Error: EISDIR: illegal operation on a directory, read',
  '    at Object.readSync (fs.js:618:3)',
  '    at tryReadSync (fs.js:383:20)',
  '    at Object.readFileSync (fs.js:420:19)',
  '    at UnableToResolveError.buildCodeFrameMessage (/app/node_modules/metro/src/node-haste/DependencyGraph/ModuleResolution.js:304:17)',
  '    at new UnableToResolveError (/app/node_modules/metro/src/node-haste/DependencyGraph/ModuleResolution.js:290:35)',
];

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function feed(lines: string[]): string[] {
  const said: string[] = [];
  const read = watchEntryNotFound((line) => said.push(line), 300);
  for (const line of lines) read(line);
  vi.advanceTimersByTime(300);
  return said;
}

it('explains the hidden entry error once the stack has printed', () => {
  const said: string[] = [];
  const read = watchEntryNotFound((line) => said.push(line), 300);
  for (const line of STACK) read(line);
  expect(said).toEqual([]);
  vi.advanceTimersByTime(300);
  expect(said).toEqual([ENTRY_NOT_FOUND_HINT]);
});

it('says nothing for an EISDIR that did not come from a module lookup', () => {
  const unrelated = [
    STACK[0] ?? '',
    '    at Object.readSync (fs.js:618:3)',
    '    at load (/app/src/config.js:4:1)',
  ];
  expect(feed(unrelated)).toEqual([]);
});

it('does not link an error line to a later, unrelated stack', () => {
  const lines = [STACK[0] ?? '', 'something else printed', STACK[4] ?? ''];
  expect(feed(lines)).toEqual([]);
});

it('folds a burst into one explanation and explains a later error again', () => {
  expect(feed([...STACK, ...STACK])).toHaveLength(1);
  const said: string[] = [];
  const read = watchEntryNotFound((line) => said.push(line), 300);
  for (const line of STACK) read(line);
  vi.advanceTimersByTime(400);
  for (const line of STACK) read(line);
  vi.advanceTimersByTime(400);
  expect(said).toHaveLength(2);
});
