import { describe, expect, it } from 'vitest';
import { diffLines, trimmedDiff } from '../apps/desktop/src/renderer/config-diff';

describe('the diff of two config files', () => {
  it('marks added and removed lines and keeps the rest', () => {
    const before = '{\n  "a": 1,\n  "b": 2\n}';
    const after = '{\n  "a": 1,\n  "b": 3\n}';
    expect(diffLines(before, after)).toEqual([
      { kind: 'same', text: '{' },
      { kind: 'same', text: '  "a": 1,' },
      { kind: 'removed', text: '  "b": 2' },
      { kind: 'added', text: '  "b": 3' },
      { kind: 'same', text: '}' },
    ]);
  });

  it('shows every line as added when there is no earlier file', () => {
    expect(diffLines('', 'x\ny').map((line) => line.kind)).toEqual(['added', 'added']);
  });

  it('is empty for two empty files and all unchanged for equal ones', () => {
    expect(diffLines('', '')).toEqual([]);
    expect(diffLines('a\nb', 'a\nb').every((line) => line.kind === 'same')).toBe(true);
  });

  it('keeps context around a change and folds the rest into one gap', () => {
    const before = Array.from({ length: 12 }, (_, i) => `l${i}`).join('\n');
    const after = before.replace('l6', 'changed');
    const text = trimmedDiff(diffLines(before, after), 1).map((line) => line.text);
    expect(text).toEqual(['…', 'l5', 'l6', 'changed', 'l7', '…']);
  });
});
