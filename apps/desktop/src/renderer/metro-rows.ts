import type { MetroServer, Project } from '@bkb/protocol';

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

export function badgeTone(server: MetroServer): 'neutral' | 'success' | 'warning' | 'danger' {
  if (server.status === 'error') return 'danger';
  if (server.origin === 'unregistered' || server.status === 'occupied') return 'warning';
  return server.status === 'running' ? 'success' : 'neutral';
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

// The last two folders of a path, so a table row stays on one line; the full path is the tooltip
// and the detail pane's Project folder.
export function shortPath(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : path;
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

export interface MetroAction {
  id:
    | 'restart'
    | 'stop'
    | 'force-stop'
    | 'reconnect'
    | 'forget'
    | 'attach'
    | 'move-port'
    | 'copy-url'
    | 'open-console';
  label: string;
  danger: boolean;
  // The one action a table row shows as an icon button; the rest go in its menu.
  primary?: boolean;
  // Why the action cannot run now; the button is disabled and says so.
  disabledReason?: string;
  // A question to answer before running (stopping a Metro BKB did not start).
  confirm?: { title: string; body: string; confirmLabel: string };
}

// Actions the agent performs; Copy URL and Open in Console happen in the window.
export type AgentMetroAction = MetroAction & {
  id: Exclude<MetroAction['id'], 'copy-url' | 'open-console'>;
};

export function isAgentAction(action: MetroAction): action is AgentMetroAction {
  return action.id !== 'copy-url' && action.id !== 'open-console';
}

// A program that is not a Metro holds a reserved port: the owner may stop it on purpose, with
// its name and PID in the question (only that PID is signalled).
function occupantStop(server: MetroServer, occupant: { name: string; pid: number }): MetroAction {
  const force = !!server.stopStalled;
  return {
    id: force ? 'force-stop' : 'stop',
    label: force ? 'Force stop' : 'Stop process',
    danger: true,
    confirm: {
      title: `${force ? 'Force stop' : 'Stop'} ${occupant.name} on port ${server.port}?`,
      body:
        `${occupant.name} (pid ${occupant.pid}) holds port ${server.port}. It is not a Metro and ` +
        (force ? 'did not stop within 5 seconds; ' : '') +
        'it may lose unsaved work when it stops.',
      confirmLabel: force ? 'Force stop' : 'Stop process',
    },
  };
}

function stopAction(server: MetroServer): MetroAction[] {
  if (server.occupant && !isRunning(server)) return [occupantStop(server, server.occupant)];
  if (!server.canStop || !isRunning(server)) return [];
  if (server.stopStalled)
    return [
      {
        id: 'force-stop',
        label: 'Force stop',
        danger: true,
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

function consoleAction(server: MetroServer): MetroAction {
  return {
    id: 'open-console',
    label: 'Open in Console',
    danger: false,
    ...(isRunning(server) ? {} : { disabledReason: 'This Metro is not running.' }),
  };
}

// The primary action of a row: Stop while the Metro (or another program) holds the port,
// Reconnect for a saved endpoint nothing answers on. A free reserved port has none.
function markPrimary(server: MetroServer, actions: MetroAction[]): MetroAction[] {
  const id = isRunning(server) || server.occupant ? 'stop' : 'reconnect';
  return actions.map((action) => (action.id === id ? { ...action, primary: true } : action));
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
      ...(server.status === 'starting' ? { disabledReason: 'Metro is still starting.' } : {}),
    });
  actions.push(...stopAction(server));
  if (server.saved && server.workspaceId)
    actions.push({ id: 'reconnect', label: 'Reconnect', danger: false });
  else if (server.status === 'running' && server.origin === 'unregistered' && server.workspaceId)
    actions.push({ id: 'attach', label: 'Attach', danger: false });
  actions.push(consoleAction(server), { id: 'copy-url', label: 'Copy URL', danger: false });
  if (server.reservedBy)
    actions.push({
      id: 'move-port',
      label: 'Use another port',
      danger: false,
      ...(server.origin === 'bkb' && isRunning(server)
        ? { disabledReason: "Stop this project's Metro first." }
        : {}),
    });
  // Forget drops a saved endpoint and, when nothing BKB runs is on it, the reserved port.
  if ((server.saved && server.workspaceId) || (server.reservedBy && !isRunning(server)))
    actions.push({ id: 'forget', label: 'Forget', danger: true });
  return markPrimary(server, actions);
}

export interface RowActions {
  primary?: MetroAction;
  // Shown as a labelled red button, only while a stop has not finished.
  forceStop?: MetroAction;
  menu: MetroAction[];
}

// What a table row shows: one icon action, the rest in a menu with Forget last.
export function rowActions(server: MetroServer): RowActions {
  const actions = metroActions(server);
  const primary = actions.find((action) => action.primary);
  const forceStop = actions.find((action) => action.id === 'force-stop');
  return {
    ...(primary ? { primary } : {}),
    ...(forceStop ? { forceStop } : {}),
    menu: actions.filter((action) => action !== primary && action !== forceStop),
  };
}

// The action the command palette runs for "Stop Metro on port N", when a stop is possible.
export function stopActionFor(server: MetroServer): AgentMetroAction | undefined {
  return metroActions(server)
    .filter(isAgentAction)
    .find((action) => action.id === 'stop' || action.id === 'force-stop');
}
