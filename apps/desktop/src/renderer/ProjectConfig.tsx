import type { AgentSnapshot, Project } from '@bkb/protocol';
import { BuildSettings } from './BuildSettings';
import { settingsKey } from './build-settings-form';
import { ConfigAlert } from './ConfigAlert';
import { useCopySdkSetup } from './use-copy-sdk-setup';
import { LanPairing } from './LanPairing';
import { Button } from './ui/Button';
import { Disclosure, PanelSection } from './ui/Layout';
import { SetupWelcome } from './SetupWelcome';

interface Props {
  project: Project | undefined;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}

function SdkSetup({ project, snapshot }: { project: Project; snapshot: AgentSnapshot }) {
  const copy = useCopySdkSetup(project, snapshot);
  return (
    <PanelSection>
      <h2>SDK setup</h2>
      <p>The Babel plugin and register import your app needs.</p>
      <Button onClick={copy}>Copy SDK setup</Button>
    </PanelSection>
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
  return (
    <section className="connection-view">
      <h1 className="visually-hidden">Config</h1>
      <ConfigAlert project={project} file={file} run={run} />
      {file?.status !== 'invalid' && (
        <BuildSettings
          key={`${project.workspaceId}:${settingsKey(project.name, file)}`}
          project={project}
          file={file}
          snapshot={snapshot}
          run={run}
        />
      )}
      <SdkSetup project={project} snapshot={snapshot} />
      <Disclosure label="LAN pairing">
        <LanPairing key={project.workspaceId} project={project} snapshot={snapshot} run={run} />
      </Disclosure>
    </section>
  );
}
