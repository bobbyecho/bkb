import type { AgentSnapshot, MetroServer, Project, Target } from '@bkb/protocol';

export const SCAN_RANGE_TEXT = 'Scanning ports 8081 to 8120…';

// The status as words: who started the Metro, or why a row without a running Metro exists.
export function statusLabel(server: MetroServer): string {
  if (server.status === 'starting') return 'Starting';
  if (server.status === 'error') return 'Error';
  if (server.status === 'occupied') return `Used by ${server.occupant?.name ?? 'another program'}`;
  if (server.status === 'running') {
    if (server.origin === 'bkb') return 'Started by BKB';
    return server.origin === 'unregistered' ? 'Not added to BKB' : 'Started outside BKB';
  }
  return server.reservedBy ? 'Port reserved' : 'Saved endpoint';
}

export function isRunning(server: MetroServer): boolean {
  return server.status === 'running' || server.status === 'starting';
}

export function groupServers(servers: MetroServer[]): {
  running: MetroServer[];
  notRunning: MetroServer[];
} {
  return {
    running: servers.filter(isRunning),
    notRunning: servers.filter((server) => !isRunning(server)),
  };
}

export interface ProjectLabel {
  name: string | undefined;
  // The folder, shown for a Metro that no project owns.
  root: string | undefined;
  isSelected: boolean;
}

export function projectLabel(
  server: MetroServer,
  projects: Project[],
  selectedWorkspaceId: string | undefined,
): ProjectLabel {
  const project = projects.find((entry) => entry.workspaceId === server.workspaceId);
  return {
    name: project?.name,
    root: project ? undefined : server.projectRoot,
    isSelected: !!project && project.workspaceId === selectedWorkspaceId,
  };
}

// Connected apps that loaded their bundle from this Metro, matched by loopback port.
export function connectedApps(snapshot: AgentSnapshot, server: MetroServer): Target[] {
  return snapshot.targets.filter((target) => {
    if (target.kind === 'bundler' || target.status !== 'connected' || !target.metroEndpoint)
      return false;
    try {
      return Number(new URL(target.metroEndpoint).port) === server.port;
    } catch {
      return false;
    }
  });
}

export interface MetroAction {
  id: 'restart' | 'stop' | 'force-stop' | 'reconnect' | 'forget' | 'attach' | 'move-port';
  label: string;
  danger: boolean;
  // Shown in the table row as well as in the detail pane.
  inRow: boolean;
  // Why the action cannot run now; the button is disabled and says so.
  disabledReason?: string;
  // A question to answer before running (stopping a Metro BKB did not start).
  confirm?: { title: string; body: string; confirmLabel: string };
}

function stopAction(server: MetroServer): MetroAction[] {
  if (!server.canStop || !isRunning(server)) return [];
  if (server.stopStalled)
    return [
      {
        id: 'force-stop',
        label: 'Force stop',
        danger: true,
        inRow: true,
        confirm: {
          title: `Force stop the Metro on port ${server.port}?`,
          body: `It did not stop within 5 seconds. BKB will kill process ${server.pid ?? ''} without letting it clean up.`,
          confirmLabel: 'Force stop',
        },
      },
    ];
  const outside = server.origin !== 'bkb';
  return [
    {
      id: 'stop',
      label: 'Stop',
      danger: true,
      inRow: true,
      ...(outside
        ? {
            confirm: {
              title: `Stop the Metro on port ${server.port}?`,
              body:
                `It was started outside BKB (pid ${server.pid ?? 'unknown'}). ` +
                'Apps loaded from it lose Fast Refresh until it starts again.',
              confirmLabel: 'Stop Metro',
            },
          }
        : {}),
    },
  ];
}

// The actions that make sense for a row. Stop is offered only where BKB may stop the process
// (see MetroServer.canStop); a port held by another program shows no Stop at all.
export function metroActions(server: MetroServer): MetroAction[] {
  const actions: MetroAction[] = [];
  if (server.origin === 'bkb' && server.workspaceId && isRunning(server))
    actions.push({
      id: 'restart',
      label: 'Restart',
      danger: false,
      inRow: true,
      ...(server.status === 'starting' ? { disabledReason: 'Metro is still starting.' } : {}),
    });
  actions.push(...stopAction(server));
  if (server.saved && server.workspaceId)
    actions.push(
      { id: 'reconnect', label: 'Reconnect', danger: false, inRow: true },
      { id: 'forget', label: 'Forget', danger: true, inRow: true },
    );
  else if (server.status === 'running' && server.origin === 'unregistered' && server.workspaceId)
    actions.push({ id: 'attach', label: 'Attach', danger: false, inRow: true });
  if (server.reservedBy)
    actions.push({
      id: 'move-port',
      label: 'Use another port',
      danger: false,
      inRow: false,
      ...(server.origin === 'bkb' && isRunning(server)
        ? { disabledReason: "Stop this project's Metro first." }
        : {}),
    });
  return actions;
}

// The action the command palette runs for "Stop Metro on port N", when a stop is possible.
export function stopActionFor(server: MetroServer): MetroAction | undefined {
  return metroActions(server).find((action) => action.id === 'stop' || action.id === 'force-stop');
}
