import { useEffect, useState } from 'react';
import type { EditorPreferences, Project } from '@bkb/protocol';
import { editorPreferencesSchema } from '@bkb/protocol';
import { EditorSettings } from './EditorSettings';
import { PanelSection, ActionGroup } from './ui/Layout';
import { Field, SelectField } from './ui/Fields';
import { Button } from './ui/Button';
import { operationError } from './use-agent';
function useProjectEditor(project: Project) {
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<EditorPreferences | null>();
  const [saved, setSaved] = useState<EditorPreferences | null>();
  const [error, setError] = useState('');
  const [editorError, setEditorError] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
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
  const choose = async (override: boolean): Promise<void> => {
    setError('');
    setEditorError('');
    setStatus('');
    if (!override) {
      setDraft(null);
      return;
    }
    setBusy(true);
    try {
      setDraft((await window.bkb.getNavigationSettings()).preferences.editor);
    } catch (failure) {
      setError(operationError(failure));
    } finally {
      setBusy(false);
    }
  };
  const save = async (): Promise<void> => {
    if (draft === undefined || editorError) return;
    setBusy(true);
    setError('');
    try {
      await window.bkb.saveProjectEditor(project.workspaceId, draft);
      setSaved(draft);
      setStatus('Project editor saved.');
    } catch (failure) {
      setError(operationError(failure));
    } finally {
      setBusy(false);
    }
  };
  return {
    draft,
    setDraft,
    choose,
    save,
    busy,
    error,
    editorError,
    setEditorError,
    status,
    retry: () => {
      setError('');
      setAttempt((value) => value + 1);
    },
    dirty: JSON.stringify(saved) !== JSON.stringify(draft),
  };
}
export function ProjectEditorSettings({ project }: { project: Project }): React.JSX.Element {
  const state = useProjectEditor(project);
  const valid = state.draft === null || editorPreferencesSchema.safeParse(state.draft).success;
  return (
    <PanelSection aria-label="Project editor settings">
      <h2>Project editor</h2>
      <p>
        {project.name}: override only the editor. Open-source and Refresh shortcuts stay global.
      </p>
      {state.draft === undefined && state.error && (
        <Button onClick={state.retry}>Retry project editor</Button>
      )}
      <fieldset className="navigation-settings" disabled={state.busy || state.draft === undefined}>
        <legend className="visually-hidden">Project editor override</legend>
        <Field>
          Editor scope
          <SelectField
            aria-label="Project editor behavior"
            value={state.draft ? 'override' : 'inherit'}
            onChange={(event) => {
              void state.choose(event.target.value === 'override');
            }}
          >
            <option value="inherit">Use global editor</option>
            <option value="override">Override for this project</option>
          </SelectField>
        </Field>
        {state.draft && (
          <EditorSettings
            editor={state.draft}
            change={state.setDraft}
            report={state.setEditorError}
          />
        )}
        {(state.error || state.editorError) && (
          <p role="alert">{state.error || state.editorError}</p>
        )}
        <ActionGroup>
          <Button
            disabled={!state.dirty || !valid || !!state.editorError}
            onClick={() => {
              void state.save();
            }}
          >
            Save project editor
          </Button>
        </ActionGroup>
        <p role="status">
          {state.status ||
            (state.draft === undefined
              ? 'Loading project editor…'
              : state.dirty
                ? 'Unsaved changes.'
                : 'Project editor settings are saved.')}
        </p>
      </fieldset>
    </PanelSection>
  );
}
