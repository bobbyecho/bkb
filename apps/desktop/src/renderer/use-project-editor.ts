import { useEffect, useState } from 'react';
import { editorPreferencesSchema } from '@bkb/protocol';
import type { EditorPreferences, Project } from '@bkb/protocol';
import { operationError } from './use-agent';
import { useAutosave } from './use-autosave';
import { useNotify } from './ui/Notifications';

// The project's own editor, or null to use the global one (undefined while it loads). A valid
// change is saved by itself half a second after the last edit.
export function useProjectEditor(project: Project) {
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<EditorPreferences | null>();
  const [saved, setSaved] = useState<EditorPreferences | null>();
  const [error, setError] = useState('');
  const [editorError, setEditorError] = useState('');
  const notify = useNotify();
  useEffect(() => {
    let active = true;
    window.bkb
      .getNavigationSettings()
      .then(({ preferences }) => {
        if (!active) return;
        const editor =
          preferences.projectEditors?.find((entry) => entry.workspaceId === project.workspaceId)
            ?.editor ?? null;
        setDraft(editor);
        setSaved(editor);
      })
      .catch((failure: unknown) => {
        if (active) setError(operationError(failure));
      });
    return () => {
      active = false;
    };
  }, [project.workspaceId, attempt]);
  const valid = draft === null || editorPreferencesSchema.safeParse(draft).success;
  const dirty = draft !== undefined && JSON.stringify(saved) !== JSON.stringify(draft);
  const save = async (editor: EditorPreferences | null): Promise<void> => {
    setError('');
    try {
      await window.bkb.saveProjectEditor(project.workspaceId, editor);
      setSaved(editor);
      notify('Saved.', 'success');
    } catch (failure) {
      setError(operationError(failure));
    }
  };
  useAutosave(draft ?? null, draft !== undefined && dirty && valid && !editorError, save);
  // Overriding starts from the global editor; going back to it is saved like any change.
  const choose = async (override: boolean): Promise<void> => {
    setError('');
    setEditorError('');
    if (!override) {
      setDraft(null);
      return;
    }
    try {
      setDraft((await window.bkb.getNavigationSettings()).preferences.editor);
    } catch (failure) {
      setError(operationError(failure));
    }
  };
  return {
    draft,
    setDraft,
    choose,
    error,
    editorError,
    setEditorError,
    retry: () => {
      setError('');
      setAttempt((value) => value + 1);
    },
  };
}
