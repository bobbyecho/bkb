import { useState } from 'react';
import type { ReactNode } from 'react';
import type { AgentSnapshot, PairingFileState, Project } from '@bkb/protocol';
import { draftOf, parseDraft } from './build-settings-form';
import type { BuildSettingsDraft } from './build-settings-form';
import { FoldCard } from './FoldCard';
import { Button } from './ui/Button';
import { TextArea, TextField } from './ui/Fields';
import { useNotify } from './ui/Notifications';
import { SettingRow, SettingsCard } from './ui/SettingRow';

interface Props {
  project: Project;
  file: PairingFileState | undefined;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  // The cards that follow the form, so the save bar stays in view below all of them.
  children?: ReactNode;
}

type Setter = (name: keyof BuildSettingsDraft, value: string) => void;
interface BoundDraft {
  draft: BuildSettingsDraft;
  set: Setter;
}

function TextRow({
  draft,
  set,
  name,
  label,
  placeholder,
}: BoundDraft & {
  name: keyof BuildSettingsDraft;
  label: string;
  placeholder: string;
}): React.JSX.Element {
  return (
    <SettingRow label={label}>
      <TextField
        monospace
        className="config-input"
        aria-label={label}
        value={draft[name]}
        placeholder={placeholder}
        onChange={(event) => set(name, event.target.value)}
      />
    </SettingRow>
  );
}

function AreaRow({
  draft,
  set,
  name,
  label,
  help,
  placeholder,
}: BoundDraft & {
  name: 'env' | 'preflight';
  label: string;
  help: string;
  placeholder: string;
}): React.JSX.Element {
  return (
    <SettingRow stacked label={label} description={help}>
      <TextArea
        monospace
        aria-label={label}
        value={draft[name]}
        placeholder={placeholder}
        onChange={(event) => set(name, event.target.value)}
      />
    </SettingRow>
  );
}

function PlatformCards(props: BoundDraft): React.JSX.Element {
  return (
    <>
      <SettingsCard title="Android">
        <TextRow
          {...props}
          name="androidId"
          label="Application ID"
          placeholder="systems.example.app"
        />
        <TextRow {...props} name="androidVariant" label="Variant" placeholder="stagingDebug" />
      </SettingsCard>
      <SettingsCard title="iOS">
        <TextRow
          {...props}
          name="iosId"
          label="Bundle identifier"
          placeholder="systems.example.app"
        />
        <TextRow {...props} name="iosScheme" label="Scheme" placeholder="AppStaging" />
        <TextRow {...props} name="iosConfiguration" label="Configuration" placeholder="Debug" />
      </SettingsCard>
    </>
  );
}

function PreflightCard({ draft, set, project, file, run }: Props & BoundDraft): React.JSX.Element {
  const runnable = (file?.preflight ?? []).length > 0;
  return (
    <SettingsCard
      title="Preflight"
      action={
        runnable && (
          <Button
            size="compact"
            disabled={file?.approval !== 'approved'}
            onClick={() => void run(() => window.bkb.runPreflight(project.workspaceId))}
          >
            Run preflight
          </Button>
        )
      }
    >
      <AreaRow
        draft={draft}
        set={set}
        name="preflight"
        label="Commands"
        help="One per line, run in the project folder before a build or a Metro start, with your user account and shell environment. They also see BKB_ANDROID_ID, BKB_IOS_ID, BKB_VARIANT and BKB_METRO_PORT."
        placeholder="pnpm env:staging"
      />
    </SettingsCard>
  );
}

function AdvancedCard(props: BoundDraft): React.JSX.Element {
  return (
    <FoldCard title="Advanced" hint="Environment, Metro port, connection address">
      <AreaRow
        {...props}
        name="env"
        label="Environment"
        help="One NAME=value per line."
        placeholder="APP_VARIANT=staging"
      />
      <TextRow {...props} name="metroPort" label="Metro port" placeholder="BKB chooses one" />
      <TextRow
        {...props}
        name="endpoint"
        label="Connection address"
        placeholder="ws://127.0.0.1:8347"
      />
    </FoldCard>
  );
}

function SaveBar({
  error,
  onDiscard,
  onSave,
}: {
  error: string;
  onDiscard: () => void;
  onSave: () => void;
}): React.JSX.Element {
  return (
    <div className="config-savebar">
      <span className="config-savebar__text" role={error ? 'alert' : 'status'}>
        {error || 'Unsaved changes. Saving writes bkb.config.json and approves its preflight.'}
      </span>
      <div className="config-savebar__actions">
        <Button onClick={onDiscard}>Discard</Button>
        <Button variant="primary" onClick={onSave}>
          Save
        </Button>
      </div>
    </div>
  );
}

// What bkb.config.json holds: the project's name, how each platform is built, the commands that
// run before a build or a Metro start, and the environment.
export function BuildSettings(props: Props): React.JSX.Element {
  const { project, file, run, children } = props;
  const notify = useNotify();
  const [initial] = useState(() => draftOf(project.name, file));
  const [draft, setDraft] = useState<BuildSettingsDraft>(initial);
  const [error, setError] = useState('');
  const set: Setter = (name, value) => setDraft((previous) => ({ ...previous, [name]: value }));
  const dirty = (Object.keys(initial) as (keyof BuildSettingsDraft)[]).some(
    (name) => draft[name] !== initial[name],
  );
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
  const bound = { draft, set };
  return (
    <>
      <SettingsCard title="Project">
        <TextRow {...bound} name="name" label="Name" placeholder="Orders" />
      </SettingsCard>
      <PlatformCards {...bound} />
      <PreflightCard {...props} {...bound} />
      <AdvancedCard {...bound} />
      {children}
      {(dirty || error) && (
        <SaveBar
          error={error}
          onDiscard={() => {
            setDraft(initial);
            setError('');
          }}
          onSave={save}
        />
      )}
    </>
  );
}
