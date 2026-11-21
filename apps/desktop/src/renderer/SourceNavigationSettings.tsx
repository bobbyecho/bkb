import { Button } from './ui/Button';
import { ActionGroup, PanelSection } from './ui/Layout';
import { keyboardShortcutSchema } from '@bkb/protocol';
import { useNavigationSettings } from './use-navigation-settings';
import { EditorSettings } from './EditorSettings';
import { ShortcutRecorder } from './ShortcutRecorder';
import { ShortcutTestArea } from './ShortcutTestArea';

export function SourceNavigationSettings(): React.JSX.Element {
  const settings = useNavigationSettings();
  const { draft, update } = settings;
  if (!draft)
    return (
      <PanelSection>
        <h2>Source navigation</h2>
        {settings.error ? (
          <>
            <p role="alert">{settings.error}</p>
            <Button onClick={settings.retry}>Retry loading settings</Button>
          </>
        ) : (
          <p role="status">Loading source navigation settings…</p>
        )}
      </PanelSection>
    );
  return (
    <PanelSection aria-label="Source navigation settings">
      <h2>Source navigation and Refresh</h2>
      <p>
        Choose the global editor and source-navigation shortcuts. Saved project editor overrides
        take precedence.
      </p>
      <p className="muted">
        Console source navigation uses these shortcuts on resolved source buttons. The live
        element-inspector panel remains under development.
      </p>
      <fieldset className="navigation-settings" disabled={settings.saving}>
        <legend className="visually-hidden">Editor and shortcuts</legend>
        <EditorSettings
          editor={draft.editor}
          change={(editor) => update({ ...draft, editor })}
          report={settings.setEditorError}
        />
        <ShortcutRecorder
          label="Open source gesture"
          value={draft.sourceShortcut}
          change={(sourceShortcut) => update({ ...draft, sourceShortcut })}
        />
        <ShortcutRecorder
          label="Keyboard shortcut"
          value={draft.keyboardShortcut}
          keyboardOnly
          change={(shortcut) =>
            update({ ...draft, keyboardShortcut: keyboardShortcutSchema.parse(shortcut) })
          }
        />
        <RefreshShortcutSetting settings={settings} />
        <ShortcutTestArea preferences={draft} />
        {settings.validationError && <p role="alert">{settings.validationError}</p>}
        {settings.error && <p role="alert">{settings.error}</p>}
        <ActionGroup>
          <Button
            type="button"
            variant="primary"
            disabled={!settings.dirty || !!settings.validationError}
            onClick={() => {
              void settings.save();
            }}
          >
            {settings.saving ? 'Saving…' : 'Save source navigation'}
          </Button>
          <Button type="button" onClick={settings.restore}>
            Restore navigation defaults
          </Button>
        </ActionGroup>
        <p role="status" aria-live="polite">
          {settings.status || (settings.dirty ? 'Unsaved changes.' : '')}
        </p>
      </fieldset>
    </PanelSection>
  );
}

function RefreshShortcutSetting({
  settings,
}: {
  settings: ReturnType<typeof useNavigationSettings>;
}): React.JSX.Element | null {
  const draft = settings.draft;
  if (!draft?.refreshShortcut) return null;
  return (
    <ShortcutRecorder
      label="Refresh shortcut"
      value={draft.refreshShortcut}
      keyboardOnly
      purpose="refresh"
      change={(shortcut) =>
        settings.update({ ...draft, refreshShortcut: keyboardShortcutSchema.parse(shortcut) })
      }
    />
  );
}
