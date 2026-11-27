import { useContext } from 'react';
import { runEngineLabel } from './run-engine-label';
import { useCopyText } from './use-copy-text';
import type { AgentSnapshot, MetroServer } from '@bkb/protocol';
import { MetroActions } from './MetroActions';
import { badgeTone, projectLabel, statusLabel } from './metro-rows';
import type { AgentMetroAction } from './metro-rows';
import { ShowLogsContext } from './navigation';
import { Button } from './ui/Button';
import { DetailPanel } from './ui/DetailPanel';
import type { DetailFact } from './ui/DetailFacts';
import type { DetailControls } from './ui/InspectionPane';
import { ActionGroup } from './ui/Layout';
import { StatusBadge } from './ui/StatusBadge';
import { StatusNote } from './ui/StatusNote';

function BuildOutput({
  server,
  snapshot,
  run,
}: {
  server: MetroServer;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element | null {
  const workspaceId = server.workspaceId;
  if (!workspaceId || server.status !== 'running') return null;
  const attached = snapshot.metroOutputs?.find(
    (output) => output.workspaceId === workspaceId && output.endpoint === server.endpoint,
  );
  return (
    <>
      {attached ? attached.reason : 'Not attached.'}{' '}
      <Button
        size="compact"
        onClick={() => {
          void run(() =>
            attached
              ? window.bkb.detachMetroOutput(workspaceId, server.endpoint)
              : window.bkb.attachMetroOutput(workspaceId, server.endpoint),
          );
        }}
      >
        {attached ? 'Detach build output' : 'Attach build output'}
      </Button>
    </>
  );
}

const STARTED_BY = { bkb: 'BKB', external: 'Outside BKB', unregistered: 'Outside BKB' } as const;

function metroFacts(
  server: MetroServer,
  snapshot: AgentSnapshot,
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
  copy: (text: string, what: string) => void,
): DetailFact[] {
  const owner = projectLabel(server, snapshot.projects, undefined);
  const project = snapshot.projects.find((entry) => entry.workspaceId === server.workspaceId);
  const reservedBy = snapshot.projects.find((project) => project.workspaceId === server.reservedBy);
  const folder = server.projectRoot ?? owner.root;
  return [
    { label: 'Project', value: owner.name ?? 'Not added to BKB' },
    ...(folder ? [{ label: 'Folder', value: '', pathStart: folder }] : []),
    ...(project ? [{ label: 'Runs with', value: runEngineLabel(project) }] : []),
    ...(server.status === 'running'
      ? [{ label: 'Started by', value: STARTED_BY[server.origin] }]
      : []),
    {
      label: 'Endpoint',
      value: (
        <>
          <code>{server.endpoint}</code>{' '}
          <Button
            size="compact"
            aria-label={`Copy ${server.endpoint}`}
            onClick={() => copy(server.endpoint, 'the Metro URL')}
          >
            Copy
          </Button>
        </>
      ),
    },
    ...(server.pid
      ? [
          {
            label: 'Process',
            value: (
              <>
                <span className="code">pid {server.pid}</span>
                {server.command && <code className="path"> {server.command}</code>}
              </>
            ),
          },
        ]
      : []),
    ...(server.node ? [{ label: 'Node', value: server.node, mono: true }] : []),
    {
      label: 'Reservation',
      value: reservedBy
        ? `metro.port in ${reservedBy.name}'s bkb.config.json`
        : 'No project reserves it.',
    },
    { label: 'Devices', value: server.devices?.length ? server.devices.join(', ') : 'None' },
    ...(server.workspaceId && server.status === 'running'
      ? [
          {
            label: 'Build output',
            value: <BuildOutput server={server} snapshot={snapshot} run={run} />,
          },
        ]
      : []),
  ];
}

export function MetroDetail({
  server,
  snapshot,
  run,
  busy,
  choose,
  controls,
}: {
  server: MetroServer;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  busy: boolean;
  choose: (server: MetroServer, action: AgentMetroAction) => void;
  controls: DetailControls;
}): React.JSX.Element {
  const showLogs = useContext(ShowLogsContext);
  const copy = useCopyText();
  return (
    <DetailPanel
      label={`Metro on port ${server.port}`}
      lead={`Port ${server.port}`}
      badge={<StatusBadge tone={badgeTone(server)}>{statusLabel(server)}</StatusBadge>}
      facts={metroFacts(server, snapshot, run, copy)}
      controls={controls}
      tone="plain"
    >
      {server.message && <StatusNote role="status">{server.message}</StatusNote>}
      <ActionGroup>
        <MetroActions server={server} placement="detail" busy={busy} choose={choose} />
        <Button size="compact" onClick={() => showLogs('source:metro')}>
          Open in Console
        </Button>
      </ActionGroup>
    </DetailPanel>
  );
}
