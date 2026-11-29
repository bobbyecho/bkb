import type { AgentSnapshot } from '@bkb/protocol';
import { Preferences } from './Preferences';
import { ProjectConfig } from './ProjectConfig';
import { ProjectOverview } from './ProjectOverview';
import { ProjectsPage } from './ProjectsPage';
import type { useSelection } from './use-selection';
import type { MetroController } from './use-metro-actions';
import type { View } from './WorkspaceChrome';

// The pages of the Project and Workspace groups of the sidebar.
export function ProjectPages({
  view,
  snapshot,
  selection,
  run,
  metro,
}: {
  view: View;
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  metro: MetroController;
}): React.JSX.Element {
  return (
    <>
      {view === 'project' && (
        <ProjectOverview
          key={selection.project?.workspaceId ?? 'none'}
          project={selection.project}
          targetId={selection.targetId}
          deviceId={selection.deviceId}
          snapshot={snapshot}
          run={run}
        />
      )}
      {view === 'project-config' && (
        <ProjectConfig
          key={selection.project?.workspaceId ?? 'none'}
          project={selection.project}
          snapshot={snapshot}
          run={run}
        />
      )}
      {view === 'projects' && (
        <ProjectsPage
          project={selection.project}
          snapshot={snapshot}
          run={run}
          metro={metro}
          selectProject={selection.selectProject}
        />
      )}
      {view === 'preferences' && <Preferences project={selection.project} />}
    </>
  );
}
