import { useContext, useEffect, useState } from 'react';
import type { AgentSnapshot, MetroServer, Project } from '@bkb/protocol';
import { AttachMetroForm } from './AttachMetroForm';
import { MetroActions } from './MetroActions';
import { MetroDetail } from './MetroDetail';
import { badgeTone, shortPath, statusLabel, SCAN_RANGE_TEXT } from './metro-rows';
import type { AgentMetroAction } from './metro-rows';
import { NavigationContext } from './navigation';
import { projectsView, projectStatus } from './projects-rows';
import type { ProjectRow } from './projects-rows';
import { useCopyText } from './use-copy-text';
import type { MetroController } from './use-metro-actions';
import { ActionMenu } from './ui/ActionMenu';
import { Button } from './ui/Button';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { DataTable, DataTableGroup, SelectableTableRow, TableAction } from './ui/DataTable';
import { DetailUnavailable } from './ui/DetailPanel';
import { EmptyState } from './ui/EmptyState';
import { InspectionPane } from './ui/InspectionPane';
import type { DetailControls } from './ui/InspectionPane';
import { ActionGroup, PanelHeader } from './ui/Layout';
import { StatusBadge } from './ui/StatusBadge';
import { StatusNote } from './ui/StatusNote';

type Run = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
type Choose = (server: MetroServer, action: AgentMetroAction) => void;
const COLUMNS = ['Project', 'Folder', 'Metro', 'Actions'];
const rowKey = (row: ProjectRow): string => `project:${row.project.workspaceId}`;

// What one can do with the project itself, apart from its Metro.
function ProjectMenu({
  project,
  selected,
  select,
  remove,
}: {
  project: Project;
  selected: boolean;
  select: () => void;
  remove: () => void;
}): React.JSX.Element {
  const navigate = useContext(NavigationContext);
  const copy = useCopyText();
  return (
    <ActionMenu
      label={`Project actions for ${project.name}`}
      text="Project"
      items={[
        { id: 'select', label: 'Select project', disabled: selected, onSelect: select },
        {
          id: 'config',
          label: 'View config',
          description: 'Open its bkb.config.json.',
          onSelect: () => {
            select();
            navigate('project-config');
          },
        },
        { id: 'copy', label: 'Copy folder path', onSelect: () => copy(project.root, 'the path') },
        { id: 'remove', label: 'Remove', danger: true, separated: true, onSelect: remove },
      ]}
    />
  );
}

function ProjectRows(props: {
  rows: ProjectRow[];
  selectedKey: string;
  selectedWorkspaceId: string | undefined;
  busy: boolean;
  setKey: (key: string) => void;
  selectProject: (workspaceId: string) => void;
  remove: (project: Project) => void;
  choose: Choose;
}): React.JSX.Element[] {
  return props.rows.map((row) => {
    const key = rowKey(row);
    const status = projectStatus(row);
    const { project, server } = row;
    return (
      <SelectableTableRow key={key} selected={props.selectedKey === key}>
        <td className="ui-table-action-cell">
          <TableAction
            data-inspection-key={key}
            selected={props.selectedKey === key}
            onClick={() => props.setKey(key)}
          >
            {project.name}
          </TableAction>
          {project.workspaceId === props.selectedWorkspaceId && (
            <StatusBadge className="metro-this-project">This project</StatusBadge>
          )}
          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
        </td>
        <td>
          <span className="code metro-folder" title={project.root}>
            {shortPath(project.root)}
          </span>
        </td>
        <td>
          {server ? (
            <>
              :{server.port}{' '}
              <StatusBadge tone={badgeTone(server)}>{statusLabel(server)}</StatusBadge>
            </>
          ) : (
            'Not started'
          )}
        </td>
        <td className="metro-row-actions">
          <ActionGroup aria-label={`Actions for ${project.name}`}>
            {server && (
              <MetroActions
                server={server}
                placement="row"
                busy={props.busy}
                choose={props.choose}
              />
            )}
            <ProjectMenu
              project={project}
              selected={project.workspaceId === props.selectedWorkspaceId}
              select={() => props.selectProject(project.workspaceId)}
              remove={() => props.remove(project)}
            />
          </ActionGroup>
        </td>
      </SelectableTableRow>
    );
  });
}

function OtherRows({
  servers,
  selectedKey,
  busy,
  setKey,
  choose,
}: {
  servers: MetroServer[];
  selectedKey: string;
  busy: boolean;
  setKey: (key: string) => void;
  choose: Choose;
}): React.JSX.Element[] {
  return servers.map((server) => {
    const key = `metro:${server.port}`;
    return (
      <SelectableTableRow key={key} selected={selectedKey === key}>
        <td className="ui-table-action-cell">
          <TableAction
            data-inspection-key={key}
            selected={selectedKey === key}
            onClick={() => setKey(key)}
          >
            No project
          </TableAction>
        </td>
        <td>
          <span className="code metro-folder" title={server.projectRoot}>
            {server.projectRoot ? shortPath(server.projectRoot) : 'Unknown folder'}
          </span>
        </td>
        <td>
          :{server.port} <StatusBadge tone={badgeTone(server)}>{statusLabel(server)}</StatusBadge>
        </td>
        <td className="metro-row-actions">
          <MetroActions server={server} placement="row" busy={busy} choose={choose} />
        </td>
      </SelectableTableRow>
    );
  });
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

function ProjectsHeader(props: {
  scanning: boolean;
  canAttach: boolean;
  scan: () => void;
  attach: () => void;
  add: () => void;
}): React.JSX.Element {
  return (
    <PanelHeader>
      <div>
        <h1>Projects</h1>
        <p>Your projects and the Metro servers on this Mac.</p>
      </div>
      <ActionGroup>
        <Button onClick={props.add}>Add project</Button>
        <Button disabled={props.scanning} onClick={props.scan}>
          Scan ports
        </Button>
        <Button
          disabled={!props.canAttach}
          title={props.canAttach ? undefined : 'Select a project in the header first.'}
          onClick={props.attach}
        >
          Attach Metro
        </Button>
      </ActionGroup>
    </PanelHeader>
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

function ProjectsTable(props: {
  view: ReturnType<typeof projectsView>;
  selectedKey: string;
  selectedWorkspaceId: string | undefined;
  busy: boolean;
  setKey: (key: string) => void;
  selectProject: (workspaceId: string) => void;
  remove: (project: Project) => void;
  choose: Choose;
}): React.JSX.Element {
  const { view, ...rest } = props;
  return (
    <DataTable caption="Projects" headers={COLUMNS} layout="equal" hiddenHeaders={['Actions']}>
      <ProjectRows rows={view.rows} {...rest} />
      {view.others.length > 0 && (
        <DataTableGroup label="Metro without a project" columns={COLUMNS.length} />
      )}
      <OtherRows
        servers={view.others}
        selectedKey={rest.selectedKey}
        busy={rest.busy}
        setKey={rest.setKey}
        choose={rest.choose}
      />
    </DataTable>
  );
}

// Workspace › Projects: every project with its Metro. Project actions (select, view config,
// remove) and Metro actions (restart, stop) sit in the same row. It scans ports when it opens,
// after every Metro action and on Scan ports; it never polls.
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
  const [attaching, setAttaching] = useState(false);
  const [removing, setRemoving] = useState<Project>();
  const { scanning, scan, attach, choose } = metro;
  useEffect(() => {
    void scan();
    // Scanning on open is the one automatic scan; it runs once per visit.
  }, []);
  const view = projectsView(snapshot);
  const add = (): void => void run(() => window.bkb.addProject());
  return (
    <section className="metro-view">
      <ProjectsHeader
        scanning={scanning}
        canAttach={!!project}
        scan={() => void scan()}
        attach={() => setAttaching((value) => !value)}
        add={add}
      />
      {attaching && project && (
        <AttachMetroForm project={project} attach={attach} done={() => setAttaching(false)} />
      )}
      {scanning && <StatusNote role="status">{SCAN_RANGE_TEXT}</StatusNote>}
      {view.rows.length === 0 && view.others.length === 0 ? (
        <NoProjects add={add} />
      ) : (
        <InspectionPane
          scope="projects"
          label="Projects and Metro servers"
          selectedId={selectedKey}
          list={
            <ProjectsTable
              view={view}
              selectedKey={selectedKey}
              selectedWorkspaceId={project?.workspaceId}
              busy={scanning}
              setKey={setSelectedKey}
              selectProject={selectProject}
              remove={setRemoving}
              choose={choose}
            />
          }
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
