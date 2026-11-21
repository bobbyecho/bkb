import { useState } from 'react';
import { matchesSourceShortcut } from '@bkb/protocol';
import type { NavigationPreferences, ShortcutInput } from '@bkb/protocol';

export function ShortcutTestArea({
  preferences,
}: {
  preferences: NavigationPreferences;
}): React.JSX.Element {
  const [detected, setDetected] = useState(0);
  function test(input: ShortcutInput): boolean {
    if (
      !matchesSourceShortcut(preferences.sourceShortcut, input) &&
      !matchesSourceShortcut(preferences.keyboardShortcut, input)
    )
      return false;
    setDetected((count) => count + 1);
    return true;
  }
  return (
    <div className="shortcut-test">
      <h3>Try the shortcut</h3>
      <p>This checks the binding only; it does not open an editor.</p>
      <div
        role="region"
        aria-label="Shortcut test area"
        tabIndex={0}
        className="shortcut-test-area"
        onPointerDown={(event) => {
          if (test({ ...event, kind: 'mouse', button: event.button })) event.preventDefault();
        }}
        onContextMenu={(event) => {
          if (
            matchesSourceShortcut(preferences.sourceShortcut, {
              ...event,
              kind: 'mouse',
              button: 2,
            })
          )
            event.preventDefault();
        }}
        onKeyDown={(event) => {
          if (
            !event.repeat &&
            !event.nativeEvent.isComposing &&
            test({ ...event, kind: 'keyboard', code: event.code })
          )
            event.preventDefault();
        }}
      >
        Focus here, then use either binding.
      </div>
      <p role="status" aria-live="polite">
        {detected ? `Shortcut detected (${detected}).` : 'Waiting for a shortcut.'}
      </p>
    </div>
  );
}
