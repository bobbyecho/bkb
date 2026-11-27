import { LanPairing } from './LanPairing';
import { runEngineLabel } from './run-engine-label';
import { ConnectionCoverage } from './ConnectionCoverage';
import { NativeControls } from './NativeControls';
import { IntegrationExamples } from './IntegrationExamples';
import { ConnectionGuide, RuntimeConnections } from './ConnectionGuide';
import { Button } from './ui/Button';
import { Disclosure, PanelSection, PanelHeader } from './ui/Layout';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { DevicesSection } from './ConnectionSections';
import { SetupChecklist } from './SetupChecklist';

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
  return (
    <section className="connection-view">
      <PanelHeader>
        <h1>Setup</h1>
      </PanelHeader>
      {project ? (
        <>
          <SetupChecklist
            project={project}
            deviceId={props.deviceId}
            snapshot={snapshot}
            run={run}
          />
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
        <div className="empty-state">
          <h2>Choose an application folder</h2>
          <p>Connect a React Native CLI or Expo development-build project. Expo Go is excluded.</p>
          <Button
            variant="success"
            onClick={() => {
              void run(() => window.bkb.addProject());
            }}
          >
            Add project
          </Button>
        </div>
      )}
    </section>
  );
}
