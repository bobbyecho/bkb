import { LanPairing } from './LanPairing';
import { ConnectionCoverage } from './ConnectionCoverage';
import { NativeControls } from './NativeControls';
import { IntegrationExamples } from './IntegrationExamples';
import { ConnectionGuide, RuntimeConnections } from './ConnectionGuide';
import { Button } from './ui/Button';
import { Disclosure, PanelSection, PanelHeader } from './ui/Layout';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { MetroSection } from './MetroSection';
import { DevicesSection } from './ConnectionSections';
import { SetupChecklist } from './SetupChecklist';

export interface ConnectionProps {
  project: Project | undefined;
  targetId: string;
  deviceId: string;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  report: (message: string) => void;
}

function ProjectSummary({ project }: { project: Project }): React.JSX.Element {
  return (
    <PanelSection>
      <h2>{project.name}</h2>
      <p className="code path">{project.root}</p>
      <dl>
        <dt>Framework</dt>
        <dd>
          {project.framework === 'expo' ? `Expo ${project.expoVersion ?? ''}` : 'React Native CLI'}
        </dd>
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
  const { project, run, snapshot, report } = props;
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
            report={report}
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
          <Disclosure label="Metro">
            <MetroSection project={project} snapshot={snapshot} run={run} />
          </Disclosure>
          <Disclosure label="Devices">
            <DevicesSection snapshot={snapshot} run={run} />
            <NativeControls
              snapshot={snapshot}
              workspaceId={project.workspaceId}
              targetId={props.targetId}
              deviceId={props.deviceId}
              run={run}
              bindingOnly
            />
          </Disclosure>
          <Disclosure label="LAN pairing">
            <LanPairing
              key={project.workspaceId}
              project={project}
              snapshot={snapshot}
              run={run}
              report={report}
            />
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
