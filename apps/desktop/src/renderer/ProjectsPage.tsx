import { useEffect, useState } from 'react';
import type { AgentSnapshot, MetroServer, Project } from '@bkb/protocol';
import { addProjectAndSelect } from './add-project';
import { ConfigEditorDialog } from './ConfigEditorDialog';
import { MetroActions } from './MetroActions';
import { MetroDetail } from './MetroDetail';
import { badgeTone, shortPath, statusLabel, SCAN_RANGE_TEXT } from './metro-rows';
import type { AgentMetroAction } from './metro-rows';
import { projectsView, projectStatus } from './projects-rows';
import type { ProjectRow } from './projects-rows';
import { useCopyText } from './use-copy-text';
import type { MetroController } from './use-metro-actions';
import { ActionMenu } from './ui/ActionMenu';
import { Button } from './ui/Button';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { DetailUnavailable } from './ui/DetailPanel';
import { EmptyState } from './ui/EmptyState';
import { InspectionPane } from './ui/InspectionPane';
import type { DetailControls } from './ui/InspectionPane';
import { ActionGroup, PanelHeader } from './ui/Layout';
import { useNotify } from './ui/Notifications';
import { StatusBadge } from './ui/StatusBadge';

type Run = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
type Choose = (server: MetroServer, action: AgentMetroAction) => void;
const rowKey = (row: ProjectRow): string => `project:${row.project.workspaceId}`;

// What one can do with the project itself, apart from its Metro.
function ProjectMenu({
  project,
  selected,
  select,
  edit,
  remove,
}: {
  project: Project;
  selected: boolean;
  select: () => void;
  edit: () => void;
  remove: () => void;
}): React.JSX.Element {
  const copy = useCopyText();
  return (
    <ActionMenu
      label={`Manage ${project.name}`}
      text="Manage"
      items={[
        {
          id: 'select',
          label: 'Select project',
          description: 'Work on it in the header: its devices, logs and tools.',
          disabled: selected,
          disabledReason: 'This project is already selected.',
          onSelect: select,
        },
        {
          id: 'config',
          label: 'View config',
          description: 'Edit its bkb.config.json.',
          onSelect: edit,
        },
        {
          id: 'copy',
          label: 'Copy folder path',
          description: project.root,
          onSelect: () => copy(project.root, 'the path'),
        },
        {
          id: 'copy-config',
          label: 'Copy config path',
          description: 'The path of its bkb.config.json.',
          onSelect: () => copy(`${project.root}/bkb.config.json`, 'the path'),
        },
        {
          id: 'remove',
          label: 'Remove',
          description: 'Take it off this list. The folder stays on disk.',
          danger: true,
          separated: true,
          onSelect: remove,
        },
      ]}
    />
  );
}

interface CardProps {
  selectedKey: string;
  selectedWorkspaceId: string | undefined;
  busy: boolean;
  setKey: (key: string) => void;
  selectProject: (workspaceId: string) => void;
  edit: (project: Project) => void;
  remove: (project: Project) => void;
  choose: Choose;
}

function MetroLine({
  server,
  busy,
  choose,
}: {
  server: MetroServer | undefined;
  busy: boolean;
  choose: Choose;
}): React.JSX.Element {
  return (
    <div className="project-card__metro">
      <span className="project-card__label">Metro</span>
      {server ? (
        <>
          <StatusBadge tone={badgeTone(server)}>{statusLabel(server)}</StatusBadge>
          <span className="code">:{server.port}</span>
          <MetroActions server={server} placement="row" busy={busy} choose={choose} />
        </>
      ) : (
        <span className="project-card__none">Not started</span>
      )}
    </div>
  );
}

function ProjectCard({ row, ...props }: CardProps & { row: ProjectRow }): React.JSX.Element {
  const { project, server } = row;
  const key = rowKey(row);
  const current = project.workspaceId === props.selectedWorkspaceId;
  const status = projectStatus(row);
  return (
    <li
      className="project-card"
      data-current={current || undefined}
      data-selected={props.selectedKey === key || undefined}
    >
      <div className="project-card__head">
        <div className="project-card__identity">
          <div className="project-card__title">
            <Button
              variant="ghost"
              size="compact"
              className="project-card__name"
              data-inspection-key={key}
              aria-pressed={props.selectedKey === key}
              onClick={() => props.setKey(key)}
            >
              {project.name}
            </Button>
            {current && <StatusBadge>Selected</StatusBadge>}
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
          </div>
          <span className="code project-card__path" title={project.root}>
            {shortPath(project.root)}
          </span>
        </div>
        <ProjectMenu
          project={project}
          selected={current}
          select={() => props.selectProject(project.workspaceId)}
          edit={() => props.edit(project)}
          remove={() => props.remove(project)}
        />
      </div>
      <MetroLine server={server} busy={props.busy} choose={props.choose} />
    </li>
  );
}

function OtherCard({ server, ...props }: CardProps & { server: MetroServer }): React.JSX.Element {
  const key = `metro:${server.port}`;
  return (
    <li className="project-card" data-selected={props.selectedKey === key || undefined}>
      <div className="project-card__metro">
        <Button
          variant="ghost"
          size="compact"
          className="project-card__name"
          data-inspection-key={key}
          aria-pressed={props.selectedKey === key}
          onClick={() => props.setKey(key)}
        >
          :{server.port}
        </Button>
        <StatusBadge tone={badgeTone(server)}>{statusLabel(server)}</StatusBadge>
        <span className="code project-card__path" title={server.projectRoot}>
          {server.projectRoot ? shortPath(server.projectRoot) : 'Unknown folder'}
        </span>
        <MetroActions server={server} placement="row" busy={props.busy} choose={props.choose} />
      </div>
    </li>
  );
}

function PaneDetail({
  selectedKey,
  snapshot,
  run,
  busy,
  choose,
  controls,
}: {
  selectedKey: string;
  snapshot: AgentSnapshot;
  run: Run;
  busy: boolean;
  choose: Choose;
  controls: DetailControls;
}): React.JSX.Element {
  const view = projectsView(snapshot);
  const server = selectedKey.startsWith('metro:')
    ? view.others.find((entry) => `metro:${entry.port}` === selectedKey)
    : view.rows.find((row) => rowKey(row) === selectedKey)?.server;
  if (!server)
    return (
      <DetailUnavailable
        label="Metro details"
        message="This project has no Metro yet. Connect starts it."
        controls={controls}
      />
    );
  return (
    <MetroDetail
      server={server}
      snapshot={snapshot}
      run={run}
      busy={busy}
      choose={choose}
      controls={controls}
    />
  );
}

function NoProjects({ add }: { add: () => void }): React.JSX.Element {
  return (
    <EmptyState
      icon="network"
      title="No projects yet"
      actions={<Button onClick={add}>Add project</Button>}
    >
      Add the folder of a React Native app, or run npx @bkbdev/cli init in it.
    </EmptyState>
  );
}

function RemoveDialog({
  project,
  cancel,
  confirm,
}: {
  project: Project | undefined;
  cancel: () => void;
  confirm: (project: Project) => void;
}): React.JSX.Element {
  return (
    <ConfirmDialog
      open={!!project}
      title={`Remove ${project?.name ?? 'project'}?`}
      confirmLabel="Remove project"
      onCancel={cancel}
      onConfirm={() => project && confirm(project)}
    >
      <p>
        BKB stops showing this project and disconnects its runtimes. Your application files are not
        touched.
      </p>
    </ConfirmDialog>
  );
}

function ProjectsHeader(props: {
  scanning: boolean;
  scan: () => void;
  add: () => void;
}): React.JSX.Element {
  return (
    <PanelHeader>
      <div>
        <h1>Projects</h1>
        <p>
          {props.scanning ? SCAN_RANGE_TEXT : 'Your projects and the Metro servers on this Mac.'}
        </p>
      </div>
      <ActionGroup>
        <Button disabled={props.scanning} onClick={props.scan}>
          {props.scanning && <span className="scan-spinner" aria-hidden="true" />}
          {props.scanning ? 'Scanning…' : 'Scan ports'}
        </Button>
        <Button variant="primary" onClick={props.add}>
          Add project
        </Button>
      </ActionGroup>
    </PanelHeader>
  );
}

function ProjectCards(props: CardProps & { view: ReturnType<typeof projectsView> }) {
  const { view, ...rest } = props;
  return (
    <div className="project-cards">
      <ul aria-label="Projects">
        {view.rows.map((row) => (
          <ProjectCard key={rowKey(row)} row={row} {...rest} />
        ))}
      </ul>
      {view.others.length > 0 && (
        <>
          <h2 className="project-cards__group">Metro without a project</h2>
          <ul aria-label="Metro without a project">
            {view.others.map((server) => (
              <OtherCard key={server.port} server={server} {...rest} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// Workspace › Projects: every project with its Metro. Project actions (select, view config,
// remove) sit in the card's menu and Metro actions (restart, stop) on its Metro line. It scans
// ports when it opens, after every Metro action and on Scan ports; it never polls.
export function ProjectsPage({
  project,
  snapshot,
  run,
  metro,
  selectProject,
}: {
  project: Project | undefined;
  snapshot: AgentSnapshot;
  run: Run;
  metro: MetroController;
  selectProject: (workspaceId: string) => void;
}): React.JSX.Element {
  const [selectedKey, setSelectedKey] = useState('');
  const [removing, setRemoving] = useState<Project>();
  const [editing, setEditing] = useState<Project>();
  const notify = useNotify();
  const { scanning, scan, choose } = metro;
  useEffect(() => {
    void scan();
    // Scanning on open is the one automatic scan; it runs once per visit.
  }, []);
  const view = projectsView(snapshot);
  const add = (): void =>
    void addProjectAndSelect(run, snapshot, selectProject, () => window.bkb.addProject());
  const scanned = (): void => {
    void scan().then(() => notify('Scanned the Metro ports.'));
  };
  const cards = {
    selectedKey,
    selectedWorkspaceId: project?.workspaceId,
    busy: scanning,
    setKey: setSelectedKey,
    selectProject,
    edit: setEditing,
    remove: setRemoving,
    choose,
  };
  return (
    <section className="metro-view">
      <ProjectsHeader scanning={scanning} scan={scanned} add={add} />
      {scanning && <div className="scan-bar" role="progressbar" aria-label="Scanning ports" />}
      {view.rows.length === 0 && view.others.length === 0 ? (
        <NoProjects add={add} />
      ) : (
        <InspectionPane
          scope="projects"
          label="Projects and Metro servers"
          selectedId={selectedKey}
          list={<ProjectCards view={view} {...cards} />}
          detail={(controls) => (
            <PaneDetail
              selectedKey={selectedKey}
              snapshot={snapshot}
              run={run}
              busy={scanning}
              choose={choose}
              controls={controls}
            />
          )}
          close={() => setSelectedKey('')}
        />
      )}
      <ConfigEditorDialog
        project={editing}
        file={snapshot.pairingFiles?.find((state) => state.workspaceId === editing?.workspaceId)}
        run={run}
        close={() => setEditing(undefined)}
      />
      <RemoveDialog
        project={removing}
        cancel={() => setRemoving(undefined)}
        confirm={(target) => {
          setRemoving(undefined);
          void run(() => window.bkb.removeProject(target.workspaceId));
        }}
      />
    </section>
  );
}
