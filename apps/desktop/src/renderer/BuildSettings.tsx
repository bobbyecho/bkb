import { useState } from 'react';
import type { AgentSnapshot, PairingFileState, Project } from '@bkb/protocol';
import { draftOf, parseDraft } from './build-settings-form';
import type { BuildSettingsDraft } from './build-settings-form';
import { Button } from './ui/Button';
import { Field, TextArea, TextField } from './ui/Fields';
import { Disclosure, FieldGrid, PanelSection } from './ui/Layout';
import { useNotify } from './ui/Notifications';
import { StatusNote } from './ui/StatusNote';

interface Props {
  project: Project;
  file: PairingFileState | undefined;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}

type Setter = (name: keyof BuildSettingsDraft, value: string) => void;

function TextInput(props: {
  draft: BuildSettingsDraft;
  name: keyof BuildSettingsDraft;
  label: string;
  placeholder: string;
  set: Setter;
}): React.JSX.Element {
  return (
    <Field>
      {props.label}
      <TextField
        monospace
        value={props.draft[props.name]}
        placeholder={props.placeholder}
        onChange={(event) => props.set(props.name, event.target.value)}
      />
    </Field>
  );
}

function PlatformFields({ draft, set }: { draft: BuildSettingsDraft; set: Setter }) {
  const input = (name: keyof BuildSettingsDraft, label: string, placeholder: string) => (
    <TextInput draft={draft} name={name} label={label} placeholder={placeholder} set={set} />
  );
  return (
    <FieldGrid>
      {input('androidId', 'Android application ID', 'systems.example.app')}
      {input('androidVariant', 'Android variant', 'stagingDebug')}
      {input('iosId', 'iOS bundle identifier', 'systems.example.app')}
      {input('iosScheme', 'iOS scheme', 'AppStaging')}
      {input('iosConfiguration', 'iOS configuration', 'Debug')}
    </FieldGrid>
  );
}

function OverrideFields({ draft, set }: { draft: BuildSettingsDraft; set: Setter }) {
  return (
    <Disclosure label="Overrides (optional)">
      <FieldGrid>
        <TextInput
          draft={draft}
          name="metroPort"
          label="Metro port override"
          placeholder="BKB chooses one"
          set={set}
        />
        <TextInput
          draft={draft}
          name="endpoint"
          label="Connection address override"
          placeholder="ws://127.0.0.1:8347"
          set={set}
        />
      </FieldGrid>
    </Disclosure>
  );
}

function PreflightField({ draft, set, project, file, run }: Props & BoundDraft): React.JSX.Element {
  const steps = file?.preflight ?? [];
  return (
    <Field>
      Preflight commands, one per line, run in the project folder before a build or Metro start
      <TextArea
        monospace
        value={draft.preflight}
        placeholder="pnpm env:staging"
        onChange={(event) => set('preflight', event.target.value)}
      />
      {steps.length > 0 && (
        <Button
          size="compact"
          disabled={file?.approval !== 'approved'}
          onClick={() => void run(() => window.bkb.runPreflight(project.workspaceId))}
        >
          Run preflight
        </Button>
      )}
    </Field>
  );
}

interface BoundDraft {
  draft: BuildSettingsDraft;
  set: Setter;
}

// What bkb.config.json holds: the project's name, how each platform is built, the environment
// and the commands that run before a build or a Metro start.
export function BuildSettings(props: Props): React.JSX.Element {
  const { project, file, run } = props;
  const notify = useNotify();
  const [draft, setDraft] = useState<BuildSettingsDraft>(() => draftOf(project.name, file));
  const [error, setError] = useState('');
  const set: Setter = (name, value) => setDraft((previous) => ({ ...previous, [name]: value }));
  const save = (): void => {
    const parsed = parseDraft(draft);
    if ('error' in parsed) return setError(parsed.error);
    setError('');
    void run(async () => {
      const next = await window.bkb.saveProjectSettings(project.workspaceId, parsed.settings);
      notify('Saved to bkb.config.json.');
      return next;
    });
  };
  return (
    <PanelSection>
      <p>
        This is bkb.config.json: what you change here is written to the file, and what you change in
        the file shows here.
      </p>
      <TextInput draft={draft} name="name" label="Project name" placeholder="Orders" set={set} />
      <PlatformFields draft={draft} set={set} />
      <Field>
        Environment, one NAME=value per line
        <TextArea
          monospace
          value={draft.env}
          placeholder="APP_VARIANT=staging"
          onChange={(event) => set('env', event.target.value)}
        />
      </Field>
      <PreflightField {...props} draft={draft} set={set} />
      <OverrideFields draft={draft} set={set} />
      <StatusNote>
        Preflight commands run with your user account and your shell’s environment (a token from
        .zshrc is there). They also see BKB_ANDROID_ID, BKB_IOS_ID, BKB_VARIANT and BKB_METRO_PORT.
        Saving here approves them.
      </StatusNote>
      {error && <StatusNote role="alert">{error}</StatusNote>}
      <Button variant="primary" onClick={save}>
        Save
      </Button>
    </PanelSection>
  );
}
