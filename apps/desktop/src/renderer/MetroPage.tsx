import { useEffect, useState } from 'react';
import type { AgentSnapshot, MetroServer, Project } from '@bkb/protocol';
import { AttachMetroForm } from './AttachMetroForm';
import { MetroActions } from './MetroActions';
import { MetroDetail } from './MetroDetail';
import { badgeTone, groupServers, projectLabel, shortPath, statusLabel } from './metro-rows';
import type { AgentMetroAction } from './metro-rows';
import { SCAN_RANGE_TEXT } from './metro-rows';
import type { MetroController } from './use-metro-actions';
import { Button } from './ui/Button';
import { DataTable, DataTableGroup, SelectableTableRow, TableAction } from './ui/DataTable';
import { DetailUnavailable } from './ui/DetailPanel';
import { EmptyState } from './ui/EmptyState';
import type { DetailControls } from './ui/InspectionPane';
import { InspectionPane } from './ui/InspectionPane';
import { ActionGroup, PanelHeader } from './ui/Layout';
import { StatusBadge } from './ui/StatusBadge';
import { StatusNote } from './ui/StatusNote';

type Run = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
type Choose = (server: MetroServer, action: AgentMetroAction) => void;
const ACTIONS_COLUMN = 'Actions';
const COLUMNS = ['Port', 'Project', 'Status', ACTIONS_COLUMN];

function ProjectCell({
  server,
  projects,
  selectedWorkspaceId,
}: {
  server: MetroServer;
  projects: Project[];
  selectedWorkspaceId: string | undefined;
}): React.JSX.Element {
  const label = projectLabel(server, projects, selectedWorkspaceId);
  if (!label.name)
    return (
      <span className="code metro-folder" title={label.root}>
        {label.root ? shortPath(label.root) : 'Unknown project'}
      </span>
    );
  return (
    <>
      {label.name}
      {label.isSelected && <StatusBadge className="metro-this-project">This project</StatusBadge>}
    </>
  );
}

function MetroRows({
  servers,
  snapshot,
  selectedPort,
  selectedWorkspaceId,
  busy,
  select,
  choose,
}: {
  servers: MetroServer[];
  snapshot: AgentSnapshot;
  selectedPort: number;
  selectedWorkspaceId: string | undefined;
  busy: boolean;
  select: (port: number) => void;
  choose: Choose;
}): React.JSX.Element[] {
  return servers.map((server) => (
    <SelectableTableRow key={server.port} selected={selectedPort === server.port}>
      <td className="ui-table-action-cell">
        <TableAction
          data-inspection-key={String(server.port)}
          selected={selectedPort === server.port}
          onClick={() => select(server.port)}
        >
          {server.port}
        </TableAction>
      </td>
      <td>
        <ProjectCell
          server={server}
          projects={snapshot.projects}
          selectedWorkspaceId={selectedWorkspaceId}
        />
      </td>
      <td>
        <StatusBadge tone={badgeTone(server)}>{statusLabel(server)}</StatusBadge>
      </td>
      <td className="metro-row-actions">
        <MetroActions server={server} placement="row" busy={busy} choose={choose} />
      </td>
    </SelectableTableRow>
  ));
}

function MetroTable(props: {
  servers: MetroServer[];
  snapshot: AgentSnapshot;
  selectedPort: number;
  selectedWorkspaceId: string | undefined;
  busy: boolean;
  select: (port: number) => void;
  choose: Choose;
}): React.JSX.Element {
  const { running, notRunning } = groupServers(props.servers);
  return (
    <DataTable
      caption="Metro servers"
      headers={COLUMNS}
      layout="equal"
      hiddenHeaders={[ACTIONS_COLUMN]}
    >
      {running.length > 0 && <DataTableGroup label="Running" columns={COLUMNS.length} />}
      <MetroRows {...props} servers={running} />
      {notRunning.length > 0 && <DataTableGroup label="Not running" columns={COLUMNS.length} />}
      <MetroRows {...props} servers={notRunning} />
    </DataTable>
  );
}

// A machine-wide view of Metro servers: the ones BKB started, the endpoints and ports projects
// saved or reserved, and Metros that run on 8081 to 8120 without BKB knowing them. It scans
// when it opens, after every action and on Scan ports; it never polls.
export function MetroPage({
  project,
  snapshot,
  run,
  metro,
}: {
  project: Project | undefined;
  snapshot: AgentSnapshot;
  run: Run;
  metro: MetroController;
}): React.JSX.Element {
  const [selectedPort, setSelectedPort] = useState(0);
  const [attaching, setAttaching] = useState(false);
  const { scanning, scan, attach, choose } = metro;
  const servers = snapshot.metroServers ?? [];
  useEffect(() => {
    void scan();
    // Scanning on open is the one automatic scan; it runs once per visit.
  }, []);
  const selected = servers.find((server) => server.port === selectedPort);
  return (
    <section className="metro-view">
      <MetroHeader
        scanning={scanning}
        canAttach={!!project}
        scan={() => void scan()}
        attach={() => setAttaching((value) => !value)}
      />
      {attaching && project && (
        <AttachMetroForm project={project} attach={attach} done={() => setAttaching(false)} />
      )}
      {scanning && <StatusNote role="status">{SCAN_RANGE_TEXT}</StatusNote>}
      {servers.length === 0 && !scanning ? (
        <EmptyState
          icon="network"
          title="No Metro is running or saved"
          actions={
            <Button disabled={!project} onClick={() => setAttaching(true)}>
              Attach Metro
            </Button>
          }
        >
          Connect starts the project&rsquo;s Metro.
        </EmptyState>
      ) : (
        <InspectionPane
          scope="metro"
          label="Metro servers"
          selectedId={selected ? String(selected.port) : ''}
          list={
            <MetroTable
              servers={servers}
              snapshot={snapshot}
              selectedPort={selectedPort}
              selectedWorkspaceId={project?.workspaceId}
              busy={scanning}
              select={setSelectedPort}
              choose={choose}
            />
          }
          detail={(controls) =>
            metroPaneDetail(selected, { snapshot, run, busy: scanning, choose }, controls)
          }
          close={() => setSelectedPort(0)}
        />
      )}
    </section>
  );
}

function MetroHeader({
  scanning,
  canAttach,
  scan,
  attach,
}: {
  scanning: boolean;
  canAttach: boolean;
  scan: () => void;
  attach: () => void;
}): React.JSX.Element {
  return (
    <PanelHeader>
      <div>
        <h1>Metro</h1>
        <p>Metro servers on this Mac that BKB started, attached or reserved a port for.</p>
      </div>
      <ActionGroup>
        <Button disabled={scanning} onClick={scan}>
          Scan ports
        </Button>
        <Button
          disabled={!canAttach}
          title={canAttach ? undefined : 'Select a project in the header first.'}
          onClick={attach}
        >
          Attach Metro
        </Button>
      </ActionGroup>
    </PanelHeader>
  );
}

function metroPaneDetail(
  selected: MetroServer | undefined,
  context: {
    snapshot: AgentSnapshot;
    run: Run;
    busy: boolean;
    choose: Choose;
  },
  controls: DetailControls,
): React.JSX.Element {
  if (!selected)
    return (
      <DetailUnavailable
        label="Metro details"
        message="This Metro is no longer listed."
        controls={controls}
      />
    );
  return <MetroDetail server={selected} {...context} controls={controls} />;
}
