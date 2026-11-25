import { useContext } from 'react';
import type { AgentSnapshot, MetroServer } from '@bkb/protocol';
import { MetroActions } from './MetroActions';
import { connectedApps, projectLabel, statusLabel } from './metro-rows';
import type { AgentMetroAction } from './metro-rows';
import { ShowLogsContext } from './navigation';
import { Button } from './ui/Button';
import { ActionGroup } from './ui/Layout';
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
      <dt>Build output</dt>
      <dd>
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
      </dd>
    </>
  );
}

function Facts({
  server,
  snapshot,
  run,
}: {
  server: MetroServer;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const apps = connectedApps(snapshot, server);
  const owner = projectLabel(server, snapshot.projects, undefined);
  const reservedBy = snapshot.projects.find((project) => project.workspaceId === server.reservedBy);
  return (
    <dl className="metro-facts">
      <dt>Endpoint</dt>
      <dd>
        <code>{server.endpoint}</code>{' '}
        <Button
          size="compact"
          aria-label={`Copy ${server.endpoint}`}
          onClick={() => {
            void window.bkb.copyText(server.endpoint);
          }}
        >
          Copy
        </Button>
      </dd>
      <dt>Project folder</dt>
      <dd className="code path">{server.projectRoot ?? owner.root ?? 'Unknown'}</dd>
      {server.pid && (
        <>
          <dt>Process</dt>
          <dd>
            <span className="code">pid {server.pid}</span>
            {server.command && <code className="path">{server.command}</code>}
          </dd>
        </>
      )}
      {server.node && (
        <>
          <dt>Node</dt>
          <dd className="code">{server.node}</dd>
        </>
      )}
      <dt>Reservation</dt>
      <dd>
        {reservedBy
          ? `metro.port in ${reservedBy.name}'s bkb.config.json`
          : 'No project reserves it.'}
      </dd>
      <dt>Apps connected</dt>
      <dd>{apps.length ? apps.map((app) => app.name).join(', ') : 'None'}</dd>
      <BuildOutput server={server} snapshot={snapshot} run={run} />
    </dl>
  );
}

export function MetroDetail({
  server,
  snapshot,
  run,
  busy,
  choose,
  close,
}: {
  server: MetroServer;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  busy: boolean;
  choose: (server: MetroServer, action: AgentMetroAction) => void;
  close: () => void;
}): React.JSX.Element {
  const showLogs = useContext(ShowLogsContext);
  return (
    <div className="metro-detail">
      <header>
        <h2>Metro on port {server.port}</h2>
        <Button onClick={close}>Close details</Button>
      </header>
      <p>{statusLabel(server)}</p>
      {server.message && <StatusNote role="status">{server.message}</StatusNote>}
      <Facts server={server} snapshot={snapshot} run={run} />
      <ActionGroup>
        <MetroActions server={server} placement="detail" busy={busy} choose={choose} />
        <Button size="compact" onClick={() => showLogs('source:metro')}>
          Open in Console
        </Button>
      </ActionGroup>
    </div>
  );
}
