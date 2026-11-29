import type { AgentSnapshot, Project } from '@bkb/protocol';
import { BuildSettings } from './BuildSettings';
import { settingsKey } from './build-settings-form';
import { ConfigAlert } from './ConfigAlert';
import { useCopySdkSetup } from './use-copy-sdk-setup';
import { LanPairing } from './LanPairing';
import { Button } from './ui/Button';
import { FoldCard } from './FoldCard';
import { SettingRow, SettingsCard } from './ui/SettingRow';
import { SetupWelcome } from './SetupWelcome';

interface Props {
  project: Project | undefined;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}

function SdkSetup({ project, snapshot }: { project: Project; snapshot: AgentSnapshot }) {
  const copy = useCopySdkSetup(project, snapshot);
  return (
    <SettingsCard title="SDK setup">
      <SettingRow
        label="Babel plugin and register import"
        description="What your app needs to connect."
      >
        <Button onClick={copy}>Copy SDK setup</Button>
      </SettingRow>
    </SettingsCard>
  );
}

// Project › Config: the project's bkb.config.json as a form, and what to do about a change.
export function ProjectConfig({ project, snapshot, run }: Props): React.JSX.Element {
  if (!project)
    return (
      <section className="connection-view">
        <h1 className="visually-hidden">Config</h1>
        <SetupWelcome onAddProject={() => void run(() => window.bkb.addProject())} />
      </section>
    );
  const file = snapshot.pairingFiles?.find((state) => state.workspaceId === project.workspaceId);
  const lan = (
    <FoldCard title="LAN pairing" hint="Temporary access over the network">
      <LanPairing key={project.workspaceId} project={project} snapshot={snapshot} run={run} />
    </FoldCard>
  );
  const after = (
    <>
      <SdkSetup project={project} snapshot={snapshot} />
      {lan}
    </>
  );
  return (
    <section className="config-view">
      <h1 className="visually-hidden">Config</h1>
      <div className="config-panel">
        <ConfigAlert project={project} file={file} run={run} />
        {file?.status === 'invalid' ? (
          after
        ) : (
          <BuildSettings
            key={`${project.workspaceId}:${settingsKey(project.name, file)}`}
            project={project}
            file={file}
            snapshot={snapshot}
            run={run}
          >
            {after}
          </BuildSettings>
        )}
      </div>
    </section>
  );
}
