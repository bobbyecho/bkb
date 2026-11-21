import { useEffect, useState } from 'react';
import { navigationPreferencesSchema } from '@bkb/protocol';
import type { NavigationPreferences, NavigationSettingsState } from '@bkb/protocol';
import { operationError } from './use-agent';

export function useNavigationSettings() {
  const [state, setState] = useState<NavigationSettingsState>();
  const [draft, setDraft] = useState<NavigationPreferences>();
  const [error, setError] = useState('');
  const [editorError, setEditorError] = useState('');
  const [status, setStatus] = useState('');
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
  function update(preferences: NavigationPreferences): void {
    setDraft(preferences);
    setStatus('');
    setError('');
  }
  async function save(): Promise<void> {
    if (!validation.success || editorError) return;
    setSaving(true);
    setError('');
    try {
      const preferences = await window.bkb.saveNavigationSettings(validation.data);
      setState((previous) => (previous ? { ...previous, preferences } : previous));
      setDraft(preferences);
      setStatus('Settings saved.');
    } catch (failure) {
      setError(operationError(failure));
    } finally {
      setSaving(false);
    }
  }
  function restore(): void {
    if (state) update(state.defaults);
    setEditorError('');
    const needsSave = JSON.stringify(state?.preferences) !== JSON.stringify(state?.defaults);
    setStatus(
      needsSave ? 'Defaults restored. Save to apply.' : 'Default settings are already saved.',
    );
  }
  function reportEditorError(message: string): void {
    setEditorError(message);
    setStatus('');
  }
  return {
    draft,
    update,
    save,
    restore,
    saving,
    error,
    status,
    setEditorError: reportEditorError,
    validationError: editorError || validationError,
    retry: () => {
      setError('');
      setAttempt(attempt + 1);
    },
    dirty: !!draft && JSON.stringify(draft) !== JSON.stringify(state?.preferences),
  };
}
