import { useState } from 'react';
import { matchesSourceShortcut } from '@bkb/protocol';
import type { NavigationPreferences, ShortcutInput } from '@bkb/protocol';
import { SettingRow } from './ui/SettingRow';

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
    <SettingRow
      label="Try the shortcuts"
      description="Focus the box, then use either source binding. This does not open an editor."
      stacked
    >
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
        {detected ? `Shortcut detected (${detected}).` : 'Waiting for a shortcut.'}
      </div>
    </SettingRow>
  );
}
