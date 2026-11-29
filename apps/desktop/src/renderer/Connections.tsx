import { LanPairing } from './LanPairing';
import { runEngineLabel } from './run-engine-label';
import { ConnectionCoverage } from './ConnectionCoverage';
import { NativeControls } from './NativeControls';
import { IntegrationExamples } from './IntegrationExamples';
import { ConnectionGuide, RuntimeConnections } from './ConnectionGuide';
import { Disclosure, PanelSection } from './ui/Layout';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { DevicesSection } from './ConnectionSections';
import { BuildSettings } from './BuildSettings';
import { settingsKey } from './build-settings-form';
import { SetupChecklist } from './SetupChecklist';
import { SetupWelcome } from './SetupWelcome';

export interface ConnectionProps {
  project: Project | undefined;
  targetId: string;
  deviceId: string;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}

function ProjectSummary({ project }: { project: Project }): React.JSX.Element {
  return (
    <PanelSection>
      <h2>{project.name}</h2>
      <p className="code path">{project.root}</p>
      <dl>
        <dt>Runs with</dt>
        <dd>{runEngineLabel(project)}</dd>
        {project.expoVersion && (
          <>
            <dt>Expo</dt>
            <dd>{project.expoVersion}</dd>
          </>
        )}
        <dt>React Native</dt>
        <dd>{project.reactNativeVersion}</dd>
      </dl>
      <p>
        Version compatibility is under verification. A connected runtime does not establish full
        inspector or diagnostic-tool support.
      </p>
    </PanelSection>
  );
}

export function Connections(props: ConnectionProps): React.JSX.Element {
  const { project, run, snapshot } = props;
  const file = snapshot.pairingFiles?.find((state) => state.workspaceId === project?.workspaceId);
  return (
    <section className="connection-view">
      <h1 className="visually-hidden">Setup</h1>
      {project ? (
        <>
          <SetupChecklist
            project={project}
            deviceId={props.deviceId}
            snapshot={snapshot}
            run={run}
          />
          <Disclosure label="Build variant and preflight">
            <BuildSettings
              key={`${project.workspaceId}:${settingsKey(project.name, file)}`}
              project={project}
              file={file}
              run={run}
            />
          </Disclosure>
          <Disclosure label="Connected apps">
            <RuntimeConnections project={project} snapshot={snapshot} />
          </Disclosure>
          <Disclosure label="Tool coverage">
            <ConnectionGuide project={project} snapshot={snapshot} />
            <ConnectionCoverage project={project} snapshot={snapshot} />
          </Disclosure>
          <Disclosure label="Integration examples">
            <IntegrationExamples project={project} />
          </Disclosure>
          <Disclosure label="Devices">
            <DevicesSection snapshot={snapshot} run={run} />
            <NativeControls
              snapshot={snapshot}
              workspaceId={project.workspaceId}
              targetId={props.targetId}
              deviceId={props.deviceId}
              run={run}
            />
          </Disclosure>
          <Disclosure label="LAN pairing">
            <LanPairing key={project.workspaceId} project={project} snapshot={snapshot} run={run} />
          </Disclosure>
          <Disclosure label="Project details">
            <ProjectSummary project={project} />
          </Disclosure>
        </>
      ) : (
        <SetupWelcome
          onAddProject={() => {
            void run(() => window.bkb.addProject());
          }}
        />
      )}
    </section>
  );
}
