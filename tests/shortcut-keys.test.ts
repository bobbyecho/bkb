import { describe, expect, it } from 'vitest';
import type { SourceShortcut } from '../packages/protocol/src';
import { shortcutHint, shortcutKeys } from '../apps/desktop/src/renderer/shortcut-keys';

const keyboard = (code: string, modifiers: Partial<SourceShortcut> = {}): SourceShortcut =>
  ({
    kind: 'keyboard',
    code,
    alt: false,
    control: false,
    meta: false,
    shift: false,
    ...modifiers,
  }) as SourceShortcut;

describe('the keys a shortcut shows', () => {
  it('writes modifiers as symbols before the key', () => {
    expect(shortcutKeys(keyboard('KeyR', { meta: true }))).toEqual(['⌘', 'R']);
    expect(shortcutKeys(keyboard('Enter', { meta: true, shift: true }))).toEqual([
      '⇧',
      '⌘',
      'Enter',
    ]);
    expect(shortcutKeys(keyboard('Digit1', { control: true, alt: true }))).toEqual(['⌃', '⌥', '1']);
  });

  it('names a mouse button', () => {
    const click = {
      kind: 'mouse',
      button: 0,
      alt: false,
      control: false,
      meta: true,
      shift: false,
    } as SourceShortcut;
    expect(shortcutKeys(click)).toEqual(['⌘', 'Left click']);
  });

  it('joins single-character keys for the command palette', () => {
    expect(shortcutHint(keyboard('KeyR', { meta: true }))).toBe('⌘R');
    expect(shortcutHint(keyboard('Enter', { meta: true, shift: true }))).toBe('⇧ ⌘ Enter');
  });
});
