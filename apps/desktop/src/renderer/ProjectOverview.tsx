import { useState } from 'react';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { SetupChecklist } from './SetupChecklist';
import { SetupWelcome } from './SetupWelcome';
import { Button } from './ui/Button';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { SettingRow, SettingsCard } from './ui/SettingRow';

export interface OverviewProps {
  project: Project | undefined;
  targetId: string;
  deviceId: string;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}

// Removing a project is per project, so it sits with the project and not in Preferences.
function DangerZone({ project, run }: Pick<OverviewProps, 'run'> & { project: Project }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="project-danger">
      <SettingsCard title="Danger zone">
        <SettingRow
          label="Remove project"
          description="Removes it from BKB and disconnects its runtimes. Your application files are kept."
        >
          <Button variant="destructive" onClick={() => setConfirming(true)}>
            Remove project
          </Button>
        </SettingRow>
        <ConfirmDialog
          open={confirming}
          title={`Remove ${project.name}?`}
          confirmLabel="Remove project"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void run(() => window.bkb.removeProject(project.workspaceId));
          }}
        >
          <p>
            BKB stops showing this project and disconnects its runtimes. Your application files are
            not touched.
          </p>
        </ConfirmDialog>
      </SettingsCard>
    </div>
  );
}

// Project › Overview: whether the project is ready to connect, and what is still to do.
export function ProjectOverview(props: OverviewProps): React.JSX.Element {
  const { project, run, snapshot } = props;
  return (
    <section className="connection-view connection-view--stacked">
      <h1 className="visually-hidden">Overview</h1>
      {project ? (
        <>
          <SetupChecklist
            project={project}
            deviceId={props.deviceId}
            snapshot={snapshot}
            run={run}
          />
          <DangerZone project={project} run={run} />
        </>
      ) : (
        <SetupWelcome onAddProject={() => void run(() => window.bkb.addProject())} />
      )}
    </section>
  );
}
