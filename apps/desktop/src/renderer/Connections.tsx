import { LanPairing } from './LanPairing';
import { ConnectionCoverage } from './ConnectionCoverage';
import { NativeControls } from './NativeControls';
import { IntegrationExamples } from './IntegrationExamples';
import { ConnectionGuide, RuntimeConnections } from './ConnectionGuide';
import { Button } from './ui/Button';
import { PanelSection, PanelHeader } from './ui/Layout';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { MetroSection } from './MetroSection';
import { DevicesSection, SdkSection } from './ConnectionSections';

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
  const { project, run } = props;
  return (
    <section className="connection-view">
      <PanelHeader>
        <div>
          <h1>Connections</h1>
          <p>Connect an application, then attach its running JavaScript runtime.</p>
        </div>
      </PanelHeader>
      {project ? (
        <>
          <ConnectionGuide project={project} snapshot={props.snapshot} />
          <ProjectSummary project={project} />
          <RuntimeConnections project={project} snapshot={props.snapshot} />
          <ConnectionCoverage project={project} snapshot={props.snapshot} />
          <SdkSection project={project} snapshot={props.snapshot} report={props.report} />
          <LanPairing
            key={project.workspaceId}
            project={project}
            snapshot={props.snapshot}
            run={run}
            report={props.report}
          />
          <IntegrationExamples project={project} />
          <MetroSection project={project} snapshot={props.snapshot} run={run} />
          <DevicesSection snapshot={props.snapshot} run={run} />
          <NativeControls
            snapshot={props.snapshot}
            workspaceId={project.workspaceId}
            targetId={props.targetId}
            deviceId={props.deviceId}
            run={run}
            bindingOnly
          />
        </>
      ) : (
        <div className="empty-state">
          <h2>Choose an application folder</h2>
          <p>Connect a Community CLI or Expo development-build project.</p>
          <p>Expo Go is excluded.</p>
          <Button
            variant="primary"
            onClick={() => {
              void run(() => window.bkb.addProject());
            }}
          >
            Connect project
          </Button>
        </div>
      )}
    </section>
  );
}
