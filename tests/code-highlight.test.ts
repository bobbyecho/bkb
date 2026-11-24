import { expect, it } from 'vitest';
import { highlightLine } from '../apps/desktop/src/renderer/code-highlight';
import { installCommand } from '../apps/desktop/src/renderer/package-manager';

it('marks strings and comments and keeps every character', () => {
  const line = '  [\'@bkb/core/babel\', { a: "x" }], // note';
  const tokens = highlightLine(line);
  expect(tokens.map((token) => token.text).join('')).toBe(line);
  expect(tokens.filter((token) => token.kind === 'string').map((token) => token.text)).toEqual([
    "'@bkb/core/babel'",
    '"x"',
  ]);
  expect(tokens.at(-1)).toEqual({ kind: 'comment', text: '// note' });
});

it('leaves a line without strings or comments plain', () => {
  expect(highlightLine('module.exports = {')).toEqual([
    { kind: 'plain', text: 'module.exports = {' },
  ]);
  expect(highlightLine('')).toEqual([]);
});

it('writes the install command for each package manager', () => {
  expect(installCommand('pnpm', '@bkb/plugin-zustand')).toBe('pnpm add -D @bkb/plugin-zustand');
  expect(installCommand('npm', '@bkb/plugin-zustand')).toBe('npm install -D @bkb/plugin-zustand');
  expect(installCommand('yarn', '@bkb/plugin-zustand')).toBe('yarn add -D @bkb/plugin-zustand');
});
