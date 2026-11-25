import type { Project } from '@bkb/protocol';
import { EditorSettings } from './EditorSettings';
import { SegmentedControl } from './ui/SegmentedControl';
import { SettingRow, SettingsCard } from './ui/SettingRow';
import { Button } from './ui/Button';
import { RestoreDefaults } from './PreferencesBasics';
import { useProjectEditor } from './use-project-editor';
import type { useNavigationSettings } from './use-navigation-settings';

// The editor Jump to code opens, for every project and, when a project is selected, one of its
// own. Every change is saved by itself.
export function PreferencesEditor({
  settings,
  project,
}: {
  settings: ReturnType<typeof useNavigationSettings>;
  project: Project | undefined;
}): React.JSX.Element {
  const draft = settings.draft;
  return (
    <>
      <SettingsCard
        title="Editor"
        action={
          <RestoreDefaults
            label="Restore editor and shortcut defaults"
            onClick={settings.restore}
          />
        }
      >
        {draft ? (
          <EditorSettings
            editor={draft.editor}
            change={(editor) => settings.update({ ...draft, editor })}
            report={settings.setEditorError}
            error={settings.validationError}
          />
        ) : (
          <SettingRow label="Loading the editor settings…" />
        )}
        {settings.error && (
          <SettingRow label="The settings could not be saved" error={settings.error}>
            <Button onClick={settings.retry}>Reload settings</Button>
          </SettingRow>
        )}
      </SettingsCard>
      {project && <ProjectEditorCard key={project.workspaceId} project={project} />}
    </>
  );
}

function ProjectEditorCard({ project }: { project: Project }): React.JSX.Element {
  const state = useProjectEditor(project);
  return (
    <SettingsCard title="This project">
      <SettingRow
        label="Editor for this project"
        description="Use the editor above, or choose another one for this project only."
        error={state.draft === undefined ? state.error : ''}
      >
        {state.draft === undefined ? (
          state.error ? (
            <Button onClick={state.retry}>Retry</Button>
          ) : (
            <span className="ui-setting__help">Loading…</span>
          )
        ) : (
          <SegmentedControl
            label="Editor for this project"
            value={state.draft ? 'override' : 'inherit'}
            onChange={(value) => {
              void state.choose(value === 'override');
            }}
            options={[
              { value: 'inherit', label: 'Use global' },
              { value: 'override', label: 'Override' },
            ]}
          />
        )}
      </SettingRow>
      {state.draft && (
        <EditorSettings
          editor={state.draft}
          change={state.setDraft}
          report={state.setEditorError}
          error={state.editorError || state.error}
        />
      )}
    </SettingsCard>
  );
}
