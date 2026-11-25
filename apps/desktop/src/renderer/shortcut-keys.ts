import type { SourceShortcut } from '@bkb/protocol';

const MOUSE_BUTTON = ['Left click', 'Middle click', 'Right click'];

// A shortcut as the separate keys a keycap row shows: modifiers as symbols, then the key (or
// the mouse button), for example ['⌘', '⇧', 'Enter'].
export function shortcutKeys(shortcut: SourceShortcut): string[] {
  const modifiers = [
    shortcut.control ? '⌃' : '',
    shortcut.alt ? '⌥' : '',
    shortcut.shift ? '⇧' : '',
    shortcut.meta ? '⌘' : '',
  ].filter(Boolean);
  const key =
    shortcut.kind === 'mouse'
      ? (MOUSE_BUTTON[shortcut.button] ?? 'Click')
      : shortcut.code.replace(/^Key|^Digit/, '');
  return [...modifiers, key];
}

// The same keys as one compact label (⌘R), as the command palette shows them.
export function shortcutHint(shortcut: SourceShortcut): string {
  const keys = shortcutKeys(shortcut);
  return keys.every((key) => key.length === 1) ? keys.join('') : keys.join(' ');
}
