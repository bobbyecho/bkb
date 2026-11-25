import { keyboardShortcutSchema } from '@bkb/protocol';
import { ShortcutRecorder } from './ShortcutRecorder';
import { ShortcutTestArea } from './ShortcutTestArea';
import { SettingsCard } from './ui/SettingRow';
import { RestoreDefaults } from './PreferencesBasics';
import type { useNavigationSettings } from './use-navigation-settings';

// The keys and gestures that open source and reload the app, each with its recorder, and a box
// to try them. Every change is saved by itself.
export function PreferencesShortcuts({
  settings,
}: {
  settings: ReturnType<typeof useNavigationSettings>;
}): React.JSX.Element {
  const draft = settings.draft;
  if (!draft) return <p role="status">Loading shortcuts…</p>;
  const refresh = draft.refreshShortcut;
  return (
    <SettingsCard
      title="Shortcuts"
      action={
        <RestoreDefaults label="Restore editor and shortcut defaults" onClick={settings.restore} />
      }
    >
      <ShortcutRecorder
        label="Open source gesture"
        description="Opens the source of the element you point at in the inspector preview."
        value={draft.sourceShortcut}
        change={(sourceShortcut) => settings.update({ ...draft, sourceShortcut })}
      />
      <ShortcutRecorder
        label="Keyboard shortcut"
        description="A keyboard alternative for opening source."
        value={draft.keyboardShortcut}
        keyboardOnly
        change={(shortcut) =>
          settings.update({ ...draft, keyboardShortcut: keyboardShortcutSchema.parse(shortcut) })
        }
      />
      {refresh && (
        <ShortcutRecorder
          label="Reload shortcut"
          description="Reloads the selected app, or broadcasts to the selected Metro."
          value={refresh}
          keyboardOnly
          purpose="refresh"
          change={(shortcut) =>
            settings.update({ ...draft, refreshShortcut: keyboardShortcutSchema.parse(shortcut) })
          }
        />
      )}
      <ShortcutTestArea preferences={draft} />
    </SettingsCard>
  );
}
