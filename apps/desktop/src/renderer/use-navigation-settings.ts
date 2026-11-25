import { useEffect, useState } from 'react';
import { navigationPreferencesSchema } from '@bkb/protocol';
import type { NavigationPreferences, NavigationSettingsState } from '@bkb/protocol';
import { operationError } from './use-agent';
import { useNotify } from './ui/Notifications';
import { shortcutHint } from './shortcut-keys';
import { useAutosave } from './use-autosave';

export function useNavigationSettings() {
  const [state, setState] = useState<NavigationSettingsState>();
  const [draft, setDraft] = useState<NavigationPreferences>();
  const [error, setError] = useState('');
  const [editorError, setEditorError] = useState('');
  const notify = useNotify();
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    window.bkb
      .getNavigationSettings()
      .then((settings) => {
        if (!active) return;
        setState(settings);
        setDraft(settings.preferences);
        setError('');
      })
      .catch((failure: unknown) => {
        if (active) setError(operationError(failure));
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const validation = navigationPreferencesSchema.safeParse(draft);
  const validationError =
    draft && !validation.success
      ? (validation.error.issues[0]?.message ?? 'Invalid settings.')
      : '';
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(state?.preferences);
  const save = async (preferences: NavigationPreferences): Promise<void> => {
    setSaving(true);
    setError('');
    try {
      const saved = await window.bkb.saveNavigationSettings(preferences);
      setState((previous) => (previous ? { ...previous, preferences: saved } : previous));
      // The saved form replaces the draft unless the user has already changed it again.
      setDraft((current) =>
        JSON.stringify(current) === JSON.stringify(preferences) ? saved : current,
      );
      notify('Saved.', 'success');
    } catch (failure) {
      setError(operationError(failure));
    } finally {
      setSaving(false);
    }
  };
  useAutosave(draft, dirty && validation.success && !editorError, async (preferences) => {
    if (preferences) await save(preferences);
  });
  function update(preferences: NavigationPreferences): void {
    setDraft(preferences);
    setError('');
  }
  return {
    draft,
    update,
    restore: () => {
      if (state) update(state.defaults);
      setEditorError('');
    },
    saving,
    error,
    setEditorError,
    validationError: editorError || validationError,
    retry: () => {
      setError('');
      setAttempt(attempt + 1);
    },
  };
}

// The configured Reload shortcut written with key symbols (for example ⌘R), for the command
// palette; empty until the settings are read or when the shortcut is a mouse button.
export function useReloadShortcutHint(): string {
  const [hint, setHint] = useState('');
  useEffect(() => {
    let active = true;
    window.bkb
      .getNavigationSettings()
      .then((settings) => {
        const shortcut = settings.preferences.refreshShortcut;
        if (active && shortcut?.kind === 'keyboard') setHint(shortcutHint(shortcut));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return hint;
}
