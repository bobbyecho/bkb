import { matchesSourceShortcut } from '@bkb/protocol';
import type { NavigationPreferences } from '@bkb/protocol';
import type { KeyboardEvent, MouseEvent } from 'react';
export function sourceMouseMatches(
  preferences: NavigationPreferences | undefined,
  event: MouseEvent,
): boolean {
  return (
    !!preferences &&
    matchesSourceShortcut(preferences.sourceShortcut, {
      kind: 'mouse',
      button: event.button,
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
    })
  );
}
export function sourceKeyMatches(
  preferences: NavigationPreferences | undefined,
  event: KeyboardEvent,
): boolean {
  if (!preferences || event.repeat || event.nativeEvent.isComposing) return false;
  const input = {
    kind: 'keyboard' as const,
    code: event.code,
    altKey: event.altKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    shiftKey: event.shiftKey,
  };
  return (
    matchesSourceShortcut(preferences.sourceShortcut, input) ||
    matchesSourceShortcut(preferences.keyboardShortcut, input)
  );
}
